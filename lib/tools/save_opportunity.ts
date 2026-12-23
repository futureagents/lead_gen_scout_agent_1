// Agent tool: saves the model's verdict on Freelancer projects and Reddit posts.
// The model gives only its judgement, by `ref`. Budget, bids, date, link and
// source are copied by code from the items Scout gathered, so they cannot be
// invented. The post link is the proof: an item without one is refused.
// The total is added up here.
import "server-only";

import { z } from "zod";

import { WARM_FROM } from "@/lib/scoring";
import { createAdminClient } from "@/lib/supabase/admin";
import type { RunState, ScoutTool } from "@/lib/tools/types";

// Too long is cut, not refused.
const clipped = (max: number) =>
  z.string().transform((text) => text.trim().slice(0, max).toWellFormed());

const item = z.object({
  ref: z.string().trim().min(1).max(20),
  verdict: z.enum(["match", "not_a_buyer", "off_topic"]),
  fit: z.number().int().min(0).max(40),
  budget: z.number().int().min(0).max(20),
  freshness: z.number().int().min(0).max(15),
  competition: z.number().int().min(0).max(15),
  clarity: z.number().int().min(0).max(10),
  why_it_fits: clipped(600).pipe(z.string().min(1)),
  suggested_opening: clipped(600).optional(),
  red_flags: z
    .array(clipped(200))
    .transform((flags) => flags.filter(Boolean).slice(0, 10))
    .optional(),
});

const input = z.object({ items: z.array(z.unknown()).min(1).max(30) });

const score = (max: number, what: string) => ({
  type: "integer" as const,
  minimum: 0,
  maximum: max,
  description: `${what}, 0 to ${max}.`,
});

export const definition: ScoutTool["definition"] = {
  name: "save_opportunity",
  description:
    'Save your verdict and scores for EVERY item under "Items to judge", matches and non-matches, in ONE call. Refer to each item by its ref (F1, R2…). Do not pass budgets, bid counts, dates or links: Scout\'s code copies them from the search results. The reply gives an opportunity_id for each saved item.',
  input_schema: {
    type: "object",
    properties: {
      items: {
        type: "array",
        items: {
          type: "object",
          properties: {
            ref: {
              type: "string",
              description: "The item's ref, e.g. F1 or R2.",
            },
            verdict: {
              type: "string",
              enum: ["match", "not_a_buyer", "off_topic"],
            },
            fit: score(40, "How closely it matches the user's services"),
            budget: score(20, "How clear and healthy the budget is"),
            freshness: score(15, "How new it is"),
            competition: score(15, "Fewer bids is better"),
            clarity: score(10, "How clear the brief is"),
            why_it_fits: {
              type: "string",
              description:
                "For a match: which service it matches and what the buyer wants built. For a non-match: one sentence on why not.",
            },
            suggested_opening: {
              type: "string",
              description: "Matches only: one opening line the user could use.",
            },
            red_flags: {
              type: "array",
              items: { type: "string" },
              description: "Short warnings, if any.",
            },
          },
          required: [
            "ref",
            "verdict",
            "fit",
            "budget",
            "freshness",
            "competition",
            "clarity",
            "why_it_fits",
          ],
          additionalProperties: false,
        },
      },
    },
    required: ["items"],
    additionalProperties: false,
  },
};

/** Refs saved so far in each run, so a second call is told only what is left. */
const savedRefs = new WeakMap<RunState, Set<string>>();

export const handler: ScoutTool["handler"] = async (raw, ctx) => {
  const parsed = input.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      "save_opportunity needs `items`, a list of 1 to 30 judged items.",
    );
  }
  const db = createAdminClient();
  const saved: {
    ref: string;
    opportunity_id: string;
    verdict: string;
    score_total: number;
  }[] = [];
  const refused: { ref: string; reason: string }[] = [];
  const done = new Set<string>();

  for (const rawItem of parsed.data.items) {
    const j = item.safeParse(rawItem);
    if (!j.success) {
      const ref =
        rawItem && typeof rawItem === "object" && "ref" in rawItem
          ? String((rawItem as { ref: unknown }).ref).slice(0, 20)
          : "?";
      refused.push({
        ref,
        reason: "The verdict or one of the scores is missing or out of range.",
      });
      continue;
    }
    const found = ctx.state.demandItems.get(j.data.ref);
    if (!found) {
      refused.push({
        ref: j.data.ref,
        reason: "No gathered item has this ref.",
      });
      continue;
    }
    if (done.has(j.data.ref)) {
      refused.push({ ref: j.data.ref, reason: "This ref was given twice." });
      continue;
    }
    if (!/^https?:\/\//i.test(found.url)) {
      refused.push({ ref: j.data.ref, reason: "It has no link as proof." });
      continue;
    }
    done.add(j.data.ref);

    const isMatch = j.data.verdict === "match";
    const fit = j.data.verdict === "not_a_buyer" ? 0 : j.data.fit;
    const sum =
      fit +
      j.data.budget +
      j.data.freshness +
      j.data.competition +
      j.data.clarity;
    // Every non-match stays under the Warm line, so matches always come first.
    const total = isMatch ? sum : Math.min(sum, WARM_FROM - 1);

    // `status` is left out on purpose: saving an item again keeps the user's
    // Saved or Dismissed choice.
    const row = await db
      .from("opportunities")
      .upsert(
        {
          user_id: ctx.userId,
          source: found.source,
          external_id: found.externalId,
          url: found.url,
          title: found.title,
          description: found.description,
          project_type: found.projectType,
          budget_min_amount: found.budgetMinAmount,
          budget_max_amount: found.budgetMaxAmount,
          budget_currency: found.budgetCurrency,
          budget_min_usd_equivalent: found.budgetMinUsdEquivalent,
          budget_max_usd_equivalent: found.budgetMaxUsdEquivalent,
          bid_count: found.bidCount,
          posted_at: found.postedAt,
          posted_at_estimated: found.postedAtEstimated,
          verdict: j.data.verdict,
          fit_score: fit,
          budget_score: j.data.budget,
          freshness_score: j.data.freshness,
          competition_score: j.data.competition,
          clarity_score: j.data.clarity,
          score_total: total,
          why_it_fits: j.data.why_it_fits,
          suggested_opening: isMatch
            ? (j.data.suggested_opening ?? null)
            : null,
          red_flags: j.data.red_flags ?? [],
          run_id: ctx.runId,
        },
        { onConflict: "user_id,source,external_id" },
      )
      .select("id")
      .single();
    if (row.error) {
      refused.push({ ref: j.data.ref, reason: "It could not be saved." });
      continue;
    }
    saved.push({
      ref: j.data.ref,
      opportunity_id: row.data.id,
      verdict: j.data.verdict,
      score_total: total,
    });
  }

  if (saved.length === 0) {
    throw new Error(
      `Refused: nothing was saved. ${refused.map((r) => `${r.ref}: ${r.reason}`).join(" ")}`,
    );
  }
  const savedInRun = savedRefs.get(ctx.state) ?? new Set<string>();
  for (const item of saved) savedInRun.add(item.ref);
  savedRefs.set(ctx.state, savedInRun);
  const missing = [...ctx.state.demandItems.keys()].filter(
    (ref) => !savedInRun.has(ref),
  );
  return { saved, refused, not_judged_yet: missing };
};
