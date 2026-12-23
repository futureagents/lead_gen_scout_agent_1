// Picks the one contact to show for a lead in the table.
import type { ContactRow, LeadRow } from "@/lib/database.types";

export type ContactForList = Pick<
  ContactRow,
  "lead_id" | "full_name" | "role" | "email" | "phone" | "verify_status"
>;

export type BestContact = {
  /** The person, when one is known. */
  name: string | null;
  role: string | null;
  /** An email or a phone number. */
  detail: string | null;
  /** Result of the email check. Null when the detail is not an email. */
  check: "valid" | "risky" | "unchecked" | null;
};

function emailCheck(
  contact: ContactForList,
): "valid" | "risky" | "unchecked" | "bad" | null {
  if (!contact.email) return null;
  switch (contact.verify_status) {
    case "valid":
      return "valid";
    case "catch-all":
    case "unknown":
      return "risky";
    case null:
      return "unchecked";
    default:
      return "bad";
  }
}

/**
 * A person with a valid email first, then one with a risky email, then any
 * person. Without a person: the business's own email or phone.
 */
export function bestContact(
  lead: Pick<LeadRow, "emails" | "phones">,
  contacts: ContactForList[],
): BestContact | null {
  const rank = (contact: ContactForList) => {
    const check = emailCheck(contact);
    if (check === "valid") return 0;
    if (check === "risky") return 1;
    if (check === "unchecked") return 2;
    return contact.phone ? 3 : 4;
  };
  const person = [...contacts].sort((a, b) => rank(a) - rank(b))[0];
  const check = person ? emailCheck(person) : null;

  if (person && check && check !== "bad") {
    return {
      name: person.full_name,
      role: person.role,
      detail: person.email,
      check,
    };
  }
  const email = person?.phone ? null : (lead.emails[0] ?? null);
  const detail = person?.phone ?? email ?? lead.phones[0] ?? null;
  if (!person && !detail) return null;
  return {
    name: person?.full_name ?? null,
    role: person?.role ?? null,
    detail,
    check: email ? "unchecked" : null,
  };
}
