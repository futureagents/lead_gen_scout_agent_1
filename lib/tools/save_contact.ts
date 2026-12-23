// Agent tool: saves one person at a business.
// Rules checked here in code, not left to the prompt:
// - the lead must be this user's
// - the email must be on the business's own domain
// - careers@, hr@, jobs@, recruit*@ and hireme@ are refused
// - anything on Do Not Contact is refused
// - an email that verify_email did not check in this run is refused
// - the verify status comes from this run's verify_email call, never from the model
// - invalid, spamtrap, abuse and do_not_mail emails go to Do Not Contact instead
// - a person found on a website needs the link to that page
// - placeholder names like "Front Desk" are refused
// - at most 2 contacts per business
import "server-only";

import { z } from "zod";

import type { DoNotContactReason, VerifyStatus } from "@/lib/database.types";
import { addDoNotContact } from "@/lib/do-not-contact";
import {
  findDoNotContact,
  isBlockedEmail,
  normalizeEmail,
  rootDomain,
  toE164,
} from "@/lib/leads";
import { httpLink } from "@/lib/scoring";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ScoutTool, ToolContext } from "@/lib/tools/types";

const MAX_CONTACTS_PER_LEAD = 2;

const KNOWN_STATUSES: readonly string[] = [
  "valid",
  "invalid",
  "catch-all",
  "unknown",
  "spamtrap",
  "abuse",
  "do_not_mail",
];
const BLOCK_STATUSES: readonly string[] = [
  "invalid",
  "spamtrap",
  "abuse",
  "do_not_mail",
];
const RISKY_STATUSES: readonly string[] = ["catch-all", "unknown"];

// Words that name a desk or a job, never a person.
const NOT_A_NAME = new Set(
  "admin administrator business ceo clinic company contact customer department desk director enquiries founder front head hello info information manager management managing n/a na none office owner reception receptionist sales service staff support team the unknown us".split(
    " ",
  ),
);

/** False for "Front Desk", "info@…", "Owner" and names with digits. */
function looksLikeAName(name: string): boolean {
  if (/[0-9@]/.test(name)) return false;
  const words = name.toLowerCase().match(/[\p{L}\p{M}/'’-]+/gu) ?? [];
  return words.some((word) => word.length > 1 && !NOT_A_NAME.has(word));
}

const input = z.object({
  lead_id: z.uuid(),
  full_name: z.string().trim().min(2).max(120),
  role: z.string().trim().max(120).optional(),
  email: z.string().trim().max(254).optional(),
  phone: z.string().trim().max(40).optional(),
  linkedin_url: z.string().trim().max(500).optional(),
  source: z.enum(["website", "hunter"]),
  source_url: z.string().trim().max(2000).optional(),
  hunter_score: z.number().int().min(0).max(100).optional(),
});

export const definition: ScoutTool["definition"] = {
  name: "save_contact",
  description:
    "Save one decision maker at a business (at most 2 per business). Call verify_email on the email first: an email that was not checked in this run is refused. Only a real name that appeared on a page or in Hunter's result. Only an email on the business's own domain. Read the reply: it says if the person was saved or refused, and whether the email is usable or risky.",
  input_schema: {
    type: "object",
    properties: {
      lead_id: { type: "string", description: "The business's lead id." },
      full_name: {
        type: "string",
        description: "The person's real name, as shown.",
      },
      role: { type: "string", description: "Their role, e.g. Founder." },
      email: {
        type: "string",
        description: "Their work email on the business's own domain.",
      },
      phone: { type: "string", description: "Their phone number, if shown." },
      linkedin_url: {
        type: "string",
        description: "Their LinkedIn URL, if shown.",
      },
      source: {
        type: "string",
        enum: ["website", "hunter"],
        description: "Where the person was found.",
      },
      source_url: {
        type: "string",
        description:
          "The link to the page that shows the person. Required when source is website.",
      },
      hunter_score: {
        type: "integer",
        description: "Hunter's confidence score 0-100, if it gave one.",
      },
    },
    required: ["lead_id", "full_name", "source"],
    additionalProperties: false,
  },
};

// Tool calls in one reply run at the same time. Contacts of one business are
// saved one after the other, so two calls cannot both take the last free place.
const queues = new Map<string, Promise<unknown>>();

export const handler: ScoutTool["handler"] = (raw, ctx) => {
  const key = ctx.runId;
  const before = queues.get(key) ?? Promise.resolve();
  const mine = before.then(() => save(raw, ctx));
  const settled = mine.catch(() => undefined);
  queues.set(key, settled);
  void settled.then(() => {
    if (queues.get(key) === settled) queues.delete(key);
  });
  return mine;
};

async function save(raw: unknown, ctx: ToolContext): Promise<unknown> {
  const parsed = input.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      "save_contact needs a lead_id, a full_name and a source (website or hunter).",
    );
  }
  const c = parsed.data;
  if (!looksLikeAName(c.full_name)) {
    throw new Error(
      "Refused: that is not a real person's name. Only save a name you saw.",
    );
  }
  const sourceUrl = httpLink(c.source_url);
  if (c.source === "website" && !sourceUrl) {
    throw new Error(
      "Refused: a person found on a website needs source_url, the full link to that page.",
    );
  }
  const linkedinUrl = httpLink(c.linkedin_url);
  const db = createAdminClient();

  const lead = await db
    .from("leads")
    .select("id, domain, country, do_not_contact_at")
    .eq("user_id", ctx.userId)
    .eq("id", c.lead_id)
    .maybeSingle();
  if (lead.error) throw new Error("Could not read the business.");
  if (!lead.data) throw new Error("Refused: no such business for this user.");
  if (lead.data.do_not_contact_at) {
    throw new Error("Refused: this business is marked Do not contact.");
  }

  let email: string | null = null;
  if (c.email) {
    email = normalizeEmail(c.email);
    if (!email) throw new Error("Refused: that is not an email address.");
    if (isBlockedEmail(email)) {
      throw new Error(
        "Refused: careers, HR, jobs and recruiting addresses are never saved.",
      );
    }
    const emailDomain = rootDomain(email.slice(email.lastIndexOf("@") + 1));
    if (emailDomain !== lead.data.domain) {
      throw new Error(
        `Refused: the email is not on the business's own domain (${lead.data.domain}).`,
      );
    }
  }
  const phone = c.phone ? toE164(c.phone, lead.data.country) : null;
  if (!email && !phone && !linkedinUrl) {
    throw new Error(
      "Refused: a contact needs an email, a phone or a LinkedIn URL.",
    );
  }

  const listed = await findDoNotContact(ctx.userId, {
    emails: email ? [email] : [],
    phones: phone ? [phone] : [],
    domains: [lead.data.domain],
  });
  // The status of the real check in this run. No check, no email.
  const check = email ? ctx.state.verifiedEmails.get(email) : undefined;
  if (email && !check) {
    throw new Error(
      "Refused: call verify_email on this email first. If no checks are left, save the person without the email.",
    );
  }

  if (
    listed.domains.has(lead.data.domain) ||
    (email &&
      listed.emails.has(email) &&
      !BLOCK_STATUSES.includes(check?.status ?? ""))
  ) {
    throw new Error("Refused: this contact is on the Do Not Contact list.");
  }
  const safePhone = phone && !listed.phones.has(phone) ? phone : null;

  if (email && check && BLOCK_STATUSES.includes(check.status)) {
    await addDoNotContact(ctx.userId, {
      kind: "email",
      value: email,
      reason: check.status as DoNotContactReason,
      leadId: lead.data.id,
    });
    return {
      saved: false,
      do_not_contact_added: true,
      reason: `The email check said "${check.status}", so the email went on Do Not Contact and the person was not saved.`,
    };
  }
  const verifyStatus =
    check && KNOWN_STATUSES.includes(check.status)
      ? (check.status as VerifyStatus)
      : null;

  const person = {
    full_name: c.full_name,
    source: c.source,
    source_url: sourceUrl,
    ...(c.role ? { role: c.role } : {}),
    ...(safePhone ? { phone: safePhone } : {}),
    ...(linkedinUrl ? { linkedin_url: linkedinUrl } : {}),
  };
  const emailFields = email
    ? {
        email,
        hunter_score: c.hunter_score ?? null,
        verify_status: verifyStatus,
        verify_sub_status: check?.subStatus || null,
        verified_at: new Date().toISOString(),
      }
    : {};

  const existing = await db
    .from("contacts")
    .select("id, full_name, email, is_usable")
    .eq("user_id", ctx.userId)
    .eq("lead_id", lead.data.id);
  if (existing.error) throw new Error("Could not read the saved contacts.");
  const name = c.full_name.toLowerCase();
  const same =
    (email ? existing.data.find((e) => e.email === email) : undefined) ??
    existing.data.find((e) => e.full_name?.toLowerCase() === name);

  let contactId: string;
  if (same) {
    // A saved email that works is never replaced by a different one that may not.
    const keepEmail =
      same.is_usable && same.email !== email && verifyStatus !== "valid";
    const updated = await db
      .from("contacts")
      .update({ ...person, ...(keepEmail ? {} : emailFields) })
      .eq("id", same.id)
      .eq("user_id", ctx.userId);
    if (updated.error) throw new Error("Could not update the contact.");
    contactId = same.id;
  } else {
    if (existing.data.length >= MAX_CONTACTS_PER_LEAD) {
      throw new Error(
        `Refused: this business already has ${MAX_CONTACTS_PER_LEAD} contacts.`,
      );
    }
    const inserted = await db
      .from("contacts")
      .insert({
        user_id: ctx.userId,
        lead_id: lead.data.id,
        ...person,
        ...emailFields,
      })
      .select("id")
      .single();
    if (inserted.error) throw new Error("Could not save the contact.");
    contactId = inserted.data.id;
  }

  return {
    saved: true,
    contact_id: contactId,
    updated: Boolean(same),
    verify_status: verifyStatus,
    usable: verifyStatus === "valid",
    risky: verifyStatus !== null && RISKY_STATUSES.includes(verifyStatus),
    note: email ? undefined : "Saved without an email.",
  };
}
