// The code parts of a Demand Watch run, passed to startRun / runAgent:
//   runAgent("demand_watch", {}, userId, demandWatchOptions())
// Make new options for every run: they hold that run's counts.
import "server-only";

import type { RunAgentOptions } from "@/lib/agent/runAgent";
import { clip, itemKey } from "@/lib/demand/filter";
import { gather, usableKeywords, type Gathered } from "@/lib/demand/gather";
import type { DemandStats } from "@/lib/demand/stats";
import type { GatheredItem } from "@/lib/demand/types";
import { recentVotesSection } from "@/lib/feedback-context";
import { formatCount, timeAgo } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import { untrusted } from "@/lib/tools/untrusted";

const MAX_DESCRIPTION_CHARS = 1_200;

/** What stops Demand Watch from starting, in plain words, or null. */
export function demandSetupProblem(profile: {
  services: string;
  demand_keywords: string[];
}): string | null {
  const noServices = !profile.services.trim();
  const noKeywords = usableKeywords(profile.demand_keywords).length === 0;
  if (noServices && noKeywords) {
    return "Add what you sell and at least one demand keyword in Settings first.";
  }
  if (noServices) return "Add what you sell in Settings first.";
  if (noKeywords) return "Add at least one demand keyword in Settings first.";
  return null;
}

function budgetFact(item: GatheredItem): string {
  const { budgetMinAmount: min, budgetMaxAmount: max } = item;
  const range = (a: number | null, b: number | null) =>
    [...new Set([a, b].filter((n): n is number => n !== null))]
      .map(formatCount)
      .join(" to ");
  if (min === null && max === null) return "not given";
  const usd = range(item.budgetMinUsdEquivalent, item.budgetMaxUsdEquivalent);
  return [
    `${range(min, max)} ${item.budgetCurrency ?? "(currency unknown)"}`,
    item.projectType === "hourly" ? "per hour" : "",
    usd && item.budgetCurrency !== "USD" ? `(about ${usd} USD)` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function itemForModel(item: GatheredItem, now: number): string {
  // Angle brackets are taken out so post text cannot imitate the data markers.
  const text = `Title: ${item.title}\n${clip(item.description ?? "(no text)", MAX_DESCRIPTION_CHARS)}`;
  const posted = item.postedAt
    ? `${timeAgo(item.postedAt, now)}${item.postedAtEstimated ? " (estimated)" : ""}`
    : "unknown";
  return [
    `### ${item.ref}`,
    `source: ${item.source === "freelancer" ? "Freelancer.com" : "Reddit"}${item.projectType ? `, ${item.projectType} price` : ""}`,
    `budget: ${budgetFact(item)}`,
    `bids: ${item.bidCount ?? "unknown"}`,
    `posted: ${posted}`,
    untrusted(text.replace(/[<>]/g, " ")),
  ].join("\n");
}

/** Counts what was really saved for this run, not what the model says it saved. */
async function countRun(
  gathered: Gathered,
  runId: string,
  userId: string,
): Promise<DemandStats> {
  const db = createAdminClient();
  const rows = await db
    .from("opportunities")
    .select("id, source, external_id, url, verdict")
    .eq("user_id", userId)
    .eq("run_id", runId);
  if (rows.error) throw new Error("Could not count the saved items.");

  const byKey = new Map(
    rows.data.map((row) => [
      itemKey({ source: row.source, externalId: row.external_id }),
      row,
    ]),
  );
  const filtered = { ...gathered.filtered };
  let saved = 0;
  for (const item of gathered.kept) {
    const verdict = byKey.get(itemKey(item))?.verdict;
    if (verdict === "match") saved += 1;
    else filtered[verdict ?? "not_judged"] += 1;
  }

  let wouldAlert = 0;
  if (rows.data.length > 0) {
    const alerts = await db
      .from("alerts")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("status", "would_send")
      .in(
        "opportunity_id",
        rows.data.map((row) => row.id),
      );
    if (alerts.error) throw new Error("Could not count the alerts.");
    wouldAlert = alerts.count ?? 0;

    // Only judged items are marked as seen. Items cut by the limit or never
    // judged stay unmarked, so a later run can still pick them up.
    const now = new Date().toISOString();
    const marked = await db.from("seen_items").upsert(
      rows.data.map((row) => ({
        user_id: userId,
        source: row.source,
        external_id: row.external_id,
        url: row.url,
        last_seen_at: now,
      })),
      { onConflict: "user_id,source,external_id" },
    );
    // Not fatal: the saved opportunities also count as seen.
    if (marked.error) console.error("Demand Watch: seen items not marked.");
  }

  return {
    found: gathered.found,
    filtered,
    saved,
    would_alert: wouldAlert,
    searches: gathered.searches,
    searches_failed: gathered.searchesFailed,
  };
}

export function demandWatchOptions(): Pick<
  RunAgentOptions,
  "prepare" | "finalize"
> {
  let gathered: Gathered | null = null;
  return {
    prepare: async (tools) => {
      const problem = demandSetupProblem(tools.profile);
      if (problem) throw new Error(problem);

      gathered = await gather(tools);
      if (gathered.kept.length === 0) {
        return {
          skipModel: {
            output: {
              saved: 0,
              rejected_not_a_buyer: 0,
              rejected_off_topic: 0,
              alerts_requested: 0,
              summary:
                gathered.found === 0
                  ? "The searches found no posts this time."
                  : "Nothing new to judge. Every post found was filtered out.",
            },
          },
        };
      }

      const now = Date.now();
      return {
        demandItems: gathered.kept,
        extraSections: [
          await recentVotesSection(tools.userId),
          {
            title: `Items to judge (${gathered.kept.length})`,
            body: gathered.kept
              .map((item) => itemForModel(item, now))
              .join("\n\n"),
          },
        ],
      };
    },
    finalize: async ({ runId, userId }) => {
      // The searches failed: there is nothing true to count.
      if (!gathered) return;
      return { stats: await countRun(gathered, runId, userId) };
    },
  };
}
