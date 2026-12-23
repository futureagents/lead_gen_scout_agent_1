// Demand Watch's search step: code, not the model. It searches Freelancer.com
// and Reddit, logs each search so the live view shows it, then filters.
import "server-only";

import type { PrepareTools } from "@/lib/agent/runAgent";
import {
  filterItems,
  fromFreelancer,
  fromReddit,
  type Candidate,
  type FilterOutcome,
} from "@/lib/demand/filter";
import { search as webSearch } from "@/lib/integrations/firecrawl";
import * as freelancer from "@/lib/integrations/freelancer";
import { createAdminClient } from "@/lib/supabase/admin";

const MAX_KEYWORDS = 5;
const FREELANCER_LIMIT = 20;
/** Each Reddit search costs Firecrawl credits. */
const MAX_REDDIT_SEARCHES = 3;
const REDDIT_LIMIT = 10;
const HOUR_MS = 60 * 60 * 1000;

const BUYER_PHRASES = [
  "looking for someone to build",
  "[Hiring]",
  "need someone to build",
];

export function usableKeywords(keywords: string[]): string[] {
  const seen = new Set<string>();
  return keywords
    .map((k) => k.trim())
    .filter((k) => {
      const key = k.toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, MAX_KEYWORDS);
}

/**
 * At most three Reddit searches. With more keywords than that, each hour
 * starts at a different place in the list, so over a few runs every keyword
 * is searched with every phrase.
 */
export function redditQueries(keywords: string[], now: number): string[] {
  const all = BUYER_PHRASES.flatMap((phrase) =>
    keywords.map((keyword) => `${phrase} ${keyword}`),
  );
  const count = Math.min(MAX_REDDIT_SEARCHES, all.length);
  const start = Math.floor(now / HOUR_MS) * count;
  return Array.from({ length: count }, (_, i) => all[(start + i) % all.length]);
}

export type Gathered = FilterOutcome & {
  searches: number;
  searchesFailed: number;
};

type SearchOutcome = { ok: boolean; items: Candidate[]; error?: string };

async function runSearch<T>(
  tools: PrepareTools,
  step: { tool: string; input: unknown },
  find: () => Promise<T[]>,
  read: (raw: T) => Candidate | null,
): Promise<SearchOutcome> {
  const started = Date.now();
  let raw: T[];
  try {
    raw = await find();
  } catch (error) {
    // One failed search never stops the others.
    const message = error instanceof Error ? error.message : "Search failed.";
    await tools.logStep({
      ...step,
      result: null,
      status: "error",
      error: message,
      ms: Date.now() - started,
    });
    return { ok: false, items: [], error: message };
  }
  const items = raw.map(read).filter((c): c is Candidate => c !== null);
  await tools.logStep({
    ...step,
    result: {
      results: raw.length,
      // Not a post, deleted, or without a link.
      not_usable: raw.length - items.length,
      titles: items.map((item) => item.title),
    },
    ms: Date.now() - started,
  });
  return { ok: true, items };
}

/** Which of these items the user already has, as "source:id" keys. */
async function findSeen(
  userId: string,
  items: Candidate[],
): Promise<Set<string>> {
  const seen = new Set<string>();
  const ids = [...new Set(items.map((item) => item.externalId))];
  if (ids.length === 0) return seen;
  const db = createAdminClient();
  const [saved, marked] = await Promise.all([
    db
      .from("opportunities")
      .select("source, external_id")
      .eq("user_id", userId)
      .in("external_id", ids),
    db
      .from("seen_items")
      .select("source, external_id")
      .eq("user_id", userId)
      .in("external_id", ids),
  ]);
  if (saved.error || marked.error) {
    throw new Error("Could not check which posts Scout has already seen.");
  }
  for (const row of [...saved.data, ...marked.data]) {
    seen.add(`${row.source}:${row.external_id}`);
  }
  return seen;
}

/** Searches both sites, then filters. Throws only when every search failed. */
export async function gather(tools: PrepareTools): Promise<Gathered> {
  const now = Date.now();
  const keywords = usableKeywords(tools.profile.demand_keywords);
  const jobs: Promise<SearchOutcome>[] = [];

  if (freelancer.isEnabled()) {
    for (const query of keywords) {
      jobs.push(
        runSearch(
          tools,
          {
            tool: "search_projects",
            input: { site: "freelancer.com", query },
          },
          () => freelancer.searchProjects({ query, limit: FREELANCER_LIMIT }),
          fromFreelancer,
        ),
      );
    }
  }
  for (const query of redditQueries(keywords, now)) {
    jobs.push(
      runSearch(
        tools,
        { tool: "web_search", input: { site: "reddit.com", query } },
        () =>
          webSearch({
            query,
            limit: REDDIT_LIMIT,
            includeDomains: ["reddit.com"],
            tbs: "qdr:w",
          }),
        (result) => fromReddit(result, now),
      ),
    );
  }

  const outcomes = await Promise.all(jobs);
  const failed = outcomes.filter((o) => !o.ok);
  if (failed.length === outcomes.length) {
    throw new Error(
      `Every search failed, so nothing was checked. ${failed[0]?.error ?? ""}`.trim(),
    );
  }

  const started = Date.now();
  const candidates = outcomes.flatMap((o) => o.items);
  const outcome = filterItems({
    candidates,
    seen: await findSeen(tools.userId, candidates),
    minBudgetUsd: Number(tools.profile.min_budget_usd),
    now,
  });
  await tools.logStep({
    tool: "filter_items",
    input: { found: outcome.found },
    result: {
      filtered: outcome.filtered,
      kept: outcome.kept.length,
      items: outcome.kept.map(({ ref, title }) => ({ ref, title })),
    },
    ms: Date.now() - started,
  });
  return {
    ...outcome,
    searches: outcomes.length,
    searchesFailed: failed.length,
  };
}
