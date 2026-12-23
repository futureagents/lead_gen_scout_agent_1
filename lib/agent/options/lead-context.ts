// Shared by Enrich and Assess: starting a mission for one lead, and the
// "What Scout has saved about it" part of the first message.
import "server-only";

import { z } from "zod";

import type { ContactRow, LeadRow } from "@/lib/database.types";
import { currentSignals } from "@/lib/scoring";
import { createAdminClient } from "@/lib/supabase/admin";
import { untrusted } from "@/lib/tools/untrusted";

const bodySchema = z.object({ leadId: z.uuid() });

/** Checks the page's request: the lead must be this user's and not hidden. */
export async function readLeadRequest(
  body: unknown,
  userId: string,
): Promise<{ leadId: string } | { error: string }> {
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return { error: "Open a lead first, then try again." };
  const { leadId } = parsed.data;

  const lead = await createAdminClient()
    .from("leads")
    .select("id, do_not_contact_at")
    .eq("user_id", userId)
    .eq("id", leadId)
    .maybeSingle();
  if (lead.error) throw new Error("Could not read the lead.");
  if (!lead.data) return { error: "We could not find this lead." };
  if (lead.data.do_not_contact_at) {
    return { error: "This lead is marked Do not contact." };
  }
  return { leadId };
}

export type LeadContext = {
  lead: LeadRow;
  contacts: ContactRow[];
  section: { title: string; body: string };
};

const cut = (text: string | null, max: number) =>
  text && text.length > max ? `${text.slice(0, max)}…` : text;

/** Reads what is saved about a lead. Throws when it is missing or hidden. */
export async function readLeadContext(
  userId: string,
  leadId: string,
): Promise<LeadContext> {
  const db = createAdminClient();
  const [lead, contacts, signals, score] = await Promise.all([
    db
      .from("leads")
      .select("*")
      .eq("user_id", userId)
      .eq("id", leadId)
      .maybeSingle(),
    db
      .from("contacts")
      .select("*")
      .eq("user_id", userId)
      .eq("lead_id", leadId)
      .order("created_at", { ascending: true }),
    db
      .from("signals")
      .select("kind, detail, evidence_url, seen_at, created_at, run_id")
      .eq("user_id", userId)
      .eq("lead_id", leadId)
      .order("created_at", { ascending: false })
      .limit(100),
    db
      .from("scores")
      .select("run_id")
      .eq("user_id", userId)
      .eq("lead_id", leadId)
      .maybeSingle(),
  ]);
  if (lead.error || contacts.error || signals.error || score.error) {
    throw new Error("Could not read what is saved about this lead.");
  }
  if (!lead.data) throw new Error("This lead no longer exists.");
  if (lead.data.do_not_contact_at) {
    throw new Error("This lead is marked Do not contact.");
  }

  const l = lead.data;
  const facts = {
    name: cut(l.name, 200),
    website: l.website,
    domain: l.domain,
    city: l.city,
    country: l.country,
    niche: l.niche,
    phones: l.phones.slice(0, 10),
    emails: l.emails.slice(0, 10),
    linkedin_url: l.linkedin_url,
    instagram_url: l.instagram_url,
    founder_name: l.founder_name,
    founder_linkedin_url: l.founder_linkedin_url,
    notes: cut(l.notes, 500),
    contacts: contacts.data.map((c) => ({
      name: c.full_name,
      role: c.role,
      email: c.email,
      email_check: c.verify_status,
      phone: c.phone,
      linkedin_url: c.linkedin_url,
      source_url: c.source_url,
    })),
    earlier_signals: currentSignals(signals.data, score.data, Date.now())
      .slice(0, 20)
      .map((s) => ({
        kind: s.kind,
        detail: cut(s.detail, 300),
        evidence_url: s.evidence_url,
        seen_at: s.seen_at.slice(0, 10),
      })),
  };
  return {
    lead: l,
    contacts: contacts.data,
    section: {
      title: "What Scout has saved about it",
      // Names, titles and details were found on the web.
      body: untrusted(JSON.stringify(facts, null, 2)),
    },
  };
}
