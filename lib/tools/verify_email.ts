// Agent tool: checks an email with ZeroBounce.
// The limit of 2 checks per lead is enforced by the agent loop, not here.
// In an Enrich run, an email that must never be used goes on Do Not Contact at
// once. Other missions (the health check) save nothing.
import "server-only";
import { z } from "zod";
import type { DoNotContactReason } from "@/lib/database.types";
import { addDoNotContact } from "@/lib/do-not-contact";
import type { ScoutTool } from "@/lib/tools/types";
import { validateEmail } from "@/lib/integrations/zerobounce";

const inputSchema = z.object({ email: z.string().trim().min(3).max(254) });

// Rules fixed in code (CLAUDE.md, Enrich): the model never decides these.
const RISKY = new Set(["catch-all", "unknown"]);
const DO_NOT_CONTACT = new Set(["invalid", "spamtrap", "abuse", "do_not_mail"]);

const enrichInput = z.object({ lead_id: z.uuid() });

export const definition: ScoutTool["definition"] = {
  name: "verify_email",
  description:
    "Check if an email address can receive mail. Call this before saving any email as usable. Only usable=true emails may be saved as usable. In Enrich, an email with do_not_contact=true is put on the Do Not Contact list for you: do not save it.",
  input_schema: {
    type: "object",
    properties: {
      email: { type: "string", description: "The email address to check." },
    },
    required: ["email"],
    additionalProperties: false,
  },
};

export const handler: ScoutTool["handler"] = async (input, ctx) => {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error("verify_email needs an `email`, like name@example.com.");
  }
  const { email } = parsed.data;
  const r = await validateEmail(email);
  // Remember the real result for this run. save_contact reads the status from
  // here, so the model cannot mark an email as valid by itself.
  const checked = { status: r.status, subStatus: r.subStatus };
  ctx.state.verifiedEmails.set(email.toLowerCase(), checked);
  ctx.state.verifiedEmails.set(r.address.toLowerCase(), checked);

  const blocked = DO_NOT_CONTACT.has(r.status);
  let listed = false;
  if (blocked && ctx.mission === "enrich") {
    const lead = enrichInput.safeParse(ctx.input);
    await addDoNotContact(ctx.userId, {
      kind: "email",
      value: email,
      reason: r.status as DoNotContactReason,
      leadId: lead.success ? lead.data.lead_id : null,
    });
    listed = true;
  }
  return {
    email: r.address,
    status: r.status,
    sub_status: r.subStatus,
    usable: r.status === "valid",
    risky: RISKY.has(r.status),
    do_not_contact: blocked,
    added_to_do_not_contact: listed,
    did_you_mean: r.didYouMean,
  };
};
