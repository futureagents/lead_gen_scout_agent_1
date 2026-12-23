// Agent tool: saves the 4-check score of a business.
// Every part needs its own proof link, unless it was skipped (0 points).
// The band is worked out here, never by the model.
import "server-only";

import { z } from "zod";

import { bandFor, httpLink, scoreProblems } from "@/lib/scoring";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSeen } from "@/lib/tools/seen-hosts";
import type { ScoutTool } from "@/lib/tools/types";

const points = z.number().int().min(0).max(25);
// Too long is cut, not refused: a refusal would cost one of few tool calls.
const reason = z
  .string()
  .trim()
  .min(1)
  .transform((text) => text.slice(0, 300).toWellFormed());
const link = z.string().trim().max(2000).nullish();

const input = z.object({
  lead_id: z.uuid(),
  fit: points,
  need: points,
  can_pay: points,
  reachable: points,
  fit_reason: reason,
  need_reason: reason,
  can_pay_reason: reason,
  reachable_reason: reason,
  fit_evidence_url: link,
  need_evidence_url: link,
  can_pay_evidence_url: link,
  reachable_evidence_url: link,
  needs_review: z.boolean().optional(),
  next_best_step: z
    .string()
    .trim()
    .transform((text) => text.slice(0, 300).toWellFormed())
    .optional(),
});

const check = (what: string) => ({
  type: "integer" as const,
  minimum: 0,
  maximum: 25,
  description: `${what} 0 to 25. Give 0 if you could not check it.`,
});
const why = (what: string) => ({
  type: "string" as const,
  description: `One line on what the page actually shows for ${what}. Start with "Skipped:" if you could not check it.`,
});
const proof = (what: string) => ({
  type: "string" as const,
  description: `The link to the page that shows the reason for ${what}. Leave it out only when ${what} was skipped.`,
});

export const definition: ScoutTool["definition"] = {
  name: "save_score",
  description:
    'Save the 4-check score for a business in ONE call, after save_signal. Each check is 0 to 25 with a one-line reason. Each check also needs its own evidence_url, the page that shows the reason, or the whole score is refused. Only a skipped check (0 points, reason starting with "Skipped:") may have no link. Never guess points. The Hot, Warm or Cold band is worked out by Scout\'s code.',
  input_schema: {
    type: "object",
    properties: {
      lead_id: { type: "string", description: "The business's lead id." },
      fit: check("Fit:"),
      need: check("Need:"),
      can_pay: check("Can pay:"),
      reachable: check("Reachable:"),
      fit_reason: why("Fit"),
      need_reason: why("Need"),
      can_pay_reason: why("Can pay"),
      reachable_reason: why("Reachable"),
      fit_evidence_url: proof("Fit"),
      need_evidence_url: proof("Need"),
      can_pay_evidence_url: proof("Can pay"),
      reachable_evidence_url: proof("Reachable"),
      needs_review: {
        type: "boolean",
        description: "True when you are unsure.",
      },
      next_best_step: {
        type: "string",
        description:
          "One sentence on what to pitch first, tied to the strongest signal.",
      },
    },
    required: [
      "lead_id",
      "fit",
      "need",
      "can_pay",
      "reachable",
      "fit_reason",
      "need_reason",
      "can_pay_reason",
      "reachable_reason",
    ],
    additionalProperties: false,
  },
};

export const handler: ScoutTool["handler"] = async (raw, ctx) => {
  const parsed = input.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      "save_score needs a lead_id, four whole-number scores from 0 to 25, and for each one a reason (at most 300 characters) and an evidence_url.",
    );
  }
  const s = parsed.data;
  const parts = [
    {
      label: "Fit",
      points: s.fit,
      reason: s.fit_reason,
      evidenceUrl: httpLink(s.fit_evidence_url),
    },
    {
      label: "Need",
      points: s.need,
      reason: s.need_reason,
      evidenceUrl: httpLink(s.need_evidence_url),
    },
    {
      label: "Can pay",
      points: s.can_pay,
      reason: s.can_pay_reason,
      evidenceUrl: httpLink(s.can_pay_evidence_url),
    },
    {
      label: "Reachable",
      points: s.reachable,
      reason: s.reachable_reason,
      evidenceUrl: httpLink(s.reachable_evidence_url),
    },
  ];
  const problems = scoreProblems(parts);
  if (problems.length > 0) throw new Error(`Refused: ${problems.join(" ")}`);
  const [fit, need, canPay, reachable] = parts.map((p) => p.evidenceUrl);
  const db = createAdminClient();

  const lead = await db
    .from("leads")
    .select("id, do_not_contact_at")
    .eq("user_id", ctx.userId)
    .eq("id", s.lead_id)
    .maybeSingle();
  if (lead.error) throw new Error("Could not read the business.");
  if (!lead.data) throw new Error("Refused: no such business for this user.");
  if (lead.data.do_not_contact_at) {
    throw new Error("Refused: this business is marked Do not contact.");
  }

  const unseen = parts.find(
    (p) => p.evidenceUrl && !isSeen(ctx.state, p.evidenceUrl),
  );
  if (unseen) {
    throw new Error(
      "Refused: every evidence_url must be a page you opened or found in this run.",
    );
  }

  const total = s.fit + s.need + s.can_pay + s.reachable;
  const band = bandFor(total, s.need);

  // One score per business: a new score replaces the old one.
  const saved = await db.from("scores").upsert(
    {
      user_id: ctx.userId,
      lead_id: lead.data.id,
      run_id: ctx.runId,
      fit: s.fit,
      need: s.need,
      can_pay: s.can_pay,
      reachable: s.reachable,
      fit_reason: s.fit_reason,
      need_reason: s.need_reason,
      can_pay_reason: s.can_pay_reason,
      reachable_reason: s.reachable_reason,
      band,
      fit_evidence_url: fit,
      need_evidence_url: need,
      can_pay_evidence_url: canPay,
      reachable_evidence_url: reachable,
      // scoreProblems made sure there is at least one, as the table requires.
      evidence_urls: [
        ...new Set(
          parts.flatMap((p) => (p.evidenceUrl ? [p.evidenceUrl] : [])),
        ),
      ],
      needs_review: s.needs_review ?? false,
      next_best_step: s.next_best_step ?? null,
    },
    { onConflict: "lead_id" },
  );
  if (saved.error) throw new Error("Could not save the score.");

  const marked = await db
    .from("leads")
    .update({ status: "scored" })
    .eq("id", lead.data.id)
    .eq("user_id", ctx.userId);
  if (marked.error)
    throw new Error(
      "The score was saved, but the business could not be marked as scored.",
    );

  return { saved: true, total, band };
};
