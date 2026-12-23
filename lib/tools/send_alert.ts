// Agent tool: a REQUEST for an alert. Code decides (lib/notify/send-alert.ts).
// Record-only for now: an accepted request is saved as "would_send".
import "server-only";

import { z } from "zod";

import { sendAlert } from "@/lib/notify/send-alert";
import type { ScoutTool } from "@/lib/tools/types";

const input = z
  .object({
    lead_id: z.uuid().optional(),
    opportunity_id: z.uuid().optional(),
    reason: z.string().trim().min(1).max(500),
  })
  .refine((v) => Boolean(v.lead_id) !== Boolean(v.opportunity_id));

export const definition: ScoutTool["definition"] = {
  name: "send_alert",
  description:
    "Ask Scout to alert the user about ONE strong match, after it is saved. Pass either lead_id or opportunity_id, and a one-line reason. This is only a request: Scout's code checks the user's rules and decides. A refusal is normal, so do not ask again for the same item.",
  input_schema: {
    type: "object",
    properties: {
      lead_id: { type: "string", description: "The saved business's id." },
      opportunity_id: {
        type: "string",
        description: "The id from the save_opportunity result.",
      },
      reason: {
        type: "string",
        description: "One line on why this is a strong match.",
      },
    },
    required: ["reason"],
    additionalProperties: false,
  },
};

export const handler: ScoutTool["handler"] = async (raw, ctx) => {
  const parsed = input.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      "send_alert needs a reason and exactly one of lead_id or opportunity_id.",
    );
  }
  const { lead_id, opportunity_id, reason } = parsed.data;
  const decision = await sendAlert(
    ctx.userId,
    lead_id
      ? { kind: "lead", id: lead_id }
      : { kind: "opportunity", id: opportunity_id! },
    reason,
  );
  return decision.recorded
    ? { accepted: true }
    : { accepted: false, reason: decision.reason };
};
