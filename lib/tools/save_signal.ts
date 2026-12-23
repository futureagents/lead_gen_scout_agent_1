// Agent tool: saves signs that a business needs automation.
// No link, no signal: a signal without an evidence_url is refused in code.
import "server-only";

import { z } from "zod";

import { SIGNAL_MAX_AGE_DAYS } from "@/lib/scoring";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSeen } from "@/lib/tools/seen-hosts";
import type { ScoutTool } from "@/lib/tools/types";

const httpUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === "http:" || url.protocol === "https:";
    } catch {
      return false;
    }
  });

const outer = z.object({
  lead_id: z.uuid(),
  signals: z.array(z.unknown()).min(1).max(20),
});

const signal = z.object({
  kind: z.string().trim().min(1).max(60),
  detail: z.string().trim().min(1).max(500),
  evidence_url: httpUrl,
  // "2026-12-20" or a full date and time. An unreadable date is left out, which
  // means today.
  seen_at: z
    .string()
    .trim()
    .optional()
    .transform((value) => {
      const time = value ? Date.parse(value) : NaN;
      return Number.isNaN(time) ? undefined : new Date(time).toISOString();
    }),
});

export const definition: ScoutTool["definition"] = {
  name: "save_signal",
  description:
    "Save every sign you found that a business needs automation, in ONE call. Each signal needs the evidence_url of the page that shows it. A signal with no link is refused. Say only what the page shows.",
  input_schema: {
    type: "object",
    properties: {
      lead_id: { type: "string", description: "The business's lead id." },
      signals: {
        type: "array",
        items: {
          type: "object",
          properties: {
            kind: {
              type: "string",
              description:
                "A short label, e.g. no_online_booking, no_chat_widget, contact_form_only, no_whatsapp, hiring_repetitive_roles, slow_site.",
            },
            detail: {
              type: "string",
              description: "One line on what the page shows.",
            },
            evidence_url: {
              type: "string",
              description: "The link to the page that shows it. Required.",
            },
            seen_at: {
              type: "string",
              description:
                "When the page showed it, as an ISO date. Leave out for today.",
            },
          },
          required: ["kind", "detail", "evidence_url"],
          additionalProperties: false,
        },
      },
    },
    required: ["lead_id", "signals"],
    additionalProperties: false,
  },
};

export const handler: ScoutTool["handler"] = async (raw, ctx) => {
  const parsed = outer.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      "save_signal needs a lead_id and a list of 1 to 20 signals.",
    );
  }
  const db = createAdminClient();
  const lead = await db
    .from("leads")
    .select("id, do_not_contact_at")
    .eq("user_id", ctx.userId)
    .eq("id", parsed.data.lead_id)
    .maybeSingle();
  if (lead.error) throw new Error("Could not read the business.");
  if (!lead.data) throw new Error("Refused: no such business for this user.");
  if (lead.data.do_not_contact_at) {
    throw new Error("Refused: this business is marked Do not contact.");
  }
  const leadId = lead.data.id;

  // Signals of older runs are kept: the lead page shows only the run behind
  // the current score (currentSignals in lib/scoring.ts). Here we only stop
  // the same signal being saved twice in one run.
  const earlier = await db
    .from("signals")
    .select("kind, evidence_url")
    .eq("user_id", ctx.userId)
    .eq("lead_id", leadId)
    .eq("run_id", ctx.runId);
  if (earlier.error) throw new Error("Could not read the saved signals.");
  const keyOf = (s: { kind: string; evidence_url: string }) =>
    `${s.kind.toLowerCase()} ${s.evidence_url}`;
  const known = new Set(earlier.data.map(keyOf));

  const oldest = Date.now() - SIGNAL_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
  const refused: { index: number; reason: string }[] = [];
  const rows: {
    user_id: string;
    lead_id: string;
    run_id: string;
    kind: string;
    detail: string;
    evidence_url: string;
    seen_at?: string;
  }[] = [];

  parsed.data.signals.forEach((item, index) => {
    const s = signal.safeParse(item);
    if (!s.success) {
      const noLink = s.error.issues.some((i) => i.path[0] === "evidence_url");
      refused.push({
        index,
        reason: noLink
          ? "No evidence_url (a full http or https link). No link, no signal."
          : "It needs a kind, a detail and an evidence_url.",
      });
      return;
    }
    if (!isSeen(ctx.state, s.data.evidence_url)) {
      refused.push({
        index,
        reason:
          "Its evidence_url is not a page you opened or found in this run.",
      });
      return;
    }
    if (s.data.seen_at && new Date(s.data.seen_at).getTime() < oldest) {
      refused.push({
        index,
        reason: `Older than ${SIGNAL_MAX_AGE_DAYS} days.`,
      });
      return;
    }
    if (known.has(keyOf(s.data))) {
      refused.push({ index, reason: "Already saved in this run." });
      return;
    }
    known.add(keyOf(s.data));
    rows.push({
      user_id: ctx.userId,
      lead_id: leadId,
      run_id: ctx.runId,
      kind: s.data.kind,
      detail: s.data.detail,
      evidence_url: s.data.evidence_url,
      ...(s.data.seen_at ? { seen_at: s.data.seen_at } : {}),
    });
  });

  if (rows.length > 0) {
    const inserted = await db.from("signals").insert(rows);
    if (inserted.error) throw new Error("Could not save the signals.");
  }
  if (rows.length === 0) {
    throw new Error(
      `Refused: no signal was saved. ${refused.map((r) => `#${r.index + 1}: ${r.reason}`).join(" ")}`,
    );
  }
  return { saved: rows.length, refused };
};
