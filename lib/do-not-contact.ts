// Adds an email, phone or domain to a user's Do Not Contact list and takes
// that email or phone off their saved businesses and contacts.
import "server-only";

import type {
  DoNotContactKind,
  DoNotContactReason,
} from "@/lib/database.types";
import { createAdminClient } from "@/lib/supabase/admin";

export async function addDoNotContact(
  userId: string,
  entry: {
    kind: DoNotContactKind;
    /** Already cleaned: a lower-case email, an E.164 phone or a root domain. */
    value: string;
    reason: DoNotContactReason;
    leadId?: string | null;
  },
): Promise<{ added: boolean }> {
  const db = createAdminClient();
  const value = entry.value.toLowerCase();

  const inserted = await db
    .from("do_not_contact")
    .upsert(
      {
        user_id: userId,
        kind: entry.kind,
        value,
        reason: entry.reason,
        lead_id: entry.leadId ?? null,
      },
      { onConflict: "user_id,kind,value", ignoreDuplicates: true },
    )
    .select("id");
  if (inserted.error) {
    throw new Error("Could not add to the Do Not Contact list.");
  }

  // A listed domain blocks every later save. Businesses already saved stay.
  if (entry.kind === "domain") return { added: inserted.data.length > 0 };

  const column = entry.kind === "email" ? "emails" : "phones";
  const leads = await db
    .from("leads")
    .select("id, emails, phones")
    .eq("user_id", userId)
    .contains(column, [value]);
  if (leads.error) throw new Error("Could not read the saved businesses.");
  for (const lead of leads.data) {
    const kept = lead[column].filter((v) => v.toLowerCase() !== value);
    const updated = await db
      .from("leads")
      .update(column === "emails" ? { emails: kept } : { phones: kept })
      .eq("id", lead.id)
      .eq("user_id", userId);
    if (updated.error) throw new Error("Could not update a saved business.");
  }

  const contacts =
    entry.kind === "email"
      ? await db
          .from("contacts")
          .delete()
          .eq("user_id", userId)
          .eq("email", value)
      : await db
          .from("contacts")
          .update({ phone: null })
          .eq("user_id", userId)
          .eq("phone", value);
  if (contacts.error) throw new Error("Could not update the saved contacts.");

  return { added: inserted.data.length > 0 };
}

/** Takes a domain off the list again. Used by Undo on a hidden lead. */
export async function removeDoNotContactDomain(
  userId: string,
  domain: string,
): Promise<void> {
  const removed = await createAdminClient()
    .from("do_not_contact")
    .delete()
    .eq("user_id", userId)
    .eq("kind", "domain")
    .eq("value", domain.toLowerCase());
  if (removed.error) {
    throw new Error("Could not update the Do Not Contact list.");
  }
}
