// Agent tool: puts an email, phone or domain on the user's Do Not Contact list.
import "server-only";

import { z } from "zod";

import type { DoNotContactReason } from "@/lib/database.types";
import { addDoNotContact } from "@/lib/do-not-contact";
import { normalizeEmail, rootDomain } from "@/lib/leads";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ScoutTool } from "@/lib/tools/types";

const REASONS = ["invalid", "spamtrap", "abuse", "do_not_mail"] as const;

const input = z.object({
  kind: z.enum(["email", "phone", "domain"]),
  value: z.string().trim().min(3).max(254),
  reason: z.enum(REASONS).optional(),
  lead_id: z.uuid().optional(),
});

export const definition: ScoutTool["definition"] = {
  name: "add_do_not_contact",
  description:
    "Put an email, phone or domain on the user's Do Not Contact list, so Scout never saves or shows it again. Use it when verify_email says do_not_contact is true for an email you will not save. save_contact already does this for you for the emails it is given.",
  input_schema: {
    type: "object",
    properties: {
      kind: { type: "string", enum: ["email", "phone", "domain"] },
      value: {
        type: "string",
        description:
          "The email, the phone in international form (+971…), or the domain.",
      },
      reason: {
        type: "string",
        enum: [...REASONS],
        description: "The status verify_email gave, when that is why.",
      },
      lead_id: {
        type: "string",
        description: "The business it belongs to, if known.",
      },
    },
    required: ["kind", "value"],
    additionalProperties: false,
  },
};

export const handler: ScoutTool["handler"] = async (raw, ctx) => {
  const parsed = input.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      "add_do_not_contact needs a `kind` (email, phone or domain) and a `value`.",
    );
  }
  const { kind, lead_id } = parsed.data;

  let value: string | null;
  if (kind === "email") value = normalizeEmail(parsed.data.value);
  else if (kind === "domain") value = rootDomain(parsed.data.value);
  else {
    const digits = parsed.data.value.replace(/[\s().-]/g, "");
    value = /^\+[1-9][0-9]{6,14}$/.test(digits) ? digits : null;
  }
  if (!value) {
    throw new Error(
      kind === "phone"
        ? "Refused: give the phone in international form, like +971501234567."
        : `Refused: that is not a real ${kind}.`,
    );
  }

  let leadId: string | null = null;
  if (lead_id) {
    const lead = await createAdminClient()
      .from("leads")
      .select("id")
      .eq("user_id", ctx.userId)
      .eq("id", lead_id)
      .maybeSingle();
    if (lead.error) throw new Error("Could not read the business.");
    leadId = lead.data?.id ?? null;
  }

  // Prefer the status of the real check in this run over what the model says.
  const checked =
    kind === "email" ? ctx.state.verifiedEmails.get(value)?.status : undefined;
  const reason: DoNotContactReason =
    checked && (REASONS as readonly string[]).includes(checked)
      ? (checked as DoNotContactReason)
      : (parsed.data.reason ?? "invalid");

  const result = await addDoNotContact(ctx.userId, {
    kind,
    value,
    reason,
    leadId,
  });
  return { kind, value, added: result.added, already_listed: !result.added };
};
