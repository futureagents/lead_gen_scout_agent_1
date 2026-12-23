import { Building2 } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import {
  bestContact,
  type ContactForList,
} from "@/components/app/leads/best-contact";
import { FindLeads } from "@/components/app/leads/find-leads";
import {
  LeadsTable,
  type LeadListItem,
} from "@/components/app/leads/leads-table";
import {
  EmptyState,
  LoadError,
  PageHeader,
  TableSkeleton,
} from "@/components/app/page-parts";
import { Skeleton } from "@/components/ui/skeleton";
import { getMission } from "@/lib/agent/missions";
import { requireUser } from "@/lib/auth";
import { countryName, countryOptions, matchCountry } from "@/lib/countries";
import { httpUrl } from "@/lib/leads";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Leads · Scout" };

const MAX_LEADS = 200;
const PAGE_SIZE = 1000;
const MAX_PAGES = 10;

export default function LeadsPage() {
  return (
    <>
      <PageHeader
        title="Leads"
        description="Businesses Scout has found for you. Newest first."
      />
      <Suspense
        fallback={
          <Skeleton
            className="h-48 w-full rounded-xl"
            role="status"
            aria-label="Loading the search form"
          />
        }
      >
        <FindLeadsForm />
      </Suspense>
      <Suspense fallback={<TableSkeleton />}>
        <Leads />
      </Suspense>
    </>
  );
}

async function FindLeadsForm() {
  await requireUser();
  const supabase = await createClient();
  // The form works without the profile: only its suggestions are missing then.
  const { data: profile } = await supabase
    .from("profiles")
    .select("target_niches, target_countries")
    .maybeSingle();
  const defaultCountry =
    (profile?.target_countries ?? [])
      .map(matchCountry)
      .find((code) => code !== null) ?? "";

  return (
    <FindLeads
      niches={profile?.target_niches ?? []}
      countries={countryOptions()}
      defaultCountry={defaultCountry}
    />
  );
}

type PageResult<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

/** Reads every row in pages, because one answer holds at most 1,000. Null on an error. */
async function readAll<T>(
  readPage: (from: number, to: number) => PageResult<T>,
): Promise<T[] | null> {
  const rows: T[] = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * PAGE_SIZE;
    const { data, error } = await readPage(from, from + PAGE_SIZE - 1);
    if (error || !data) return null;
    rows.push(...data);
    if (data.length < PAGE_SIZE) break;
  }
  return rows;
}

async function Leads() {
  await requireUser();
  const supabase = await createClient();
  const { data, error, count } = await supabase
    .from("leads")
    .select(
      "id, name, website, domain, country, city, source, status, phones, emails, created_at",
      { count: "exact" },
    )
    .is("do_not_contact_at", null)
    .order("created_at", { ascending: false })
    .limit(MAX_LEADS);

  if (error) return <LoadError what="your leads" />;
  const oldest = data.at(-1);
  if (!oldest) {
    return (
      <EmptyState
        icon={Building2}
        title="No leads yet"
        description="Fill in the form above and press Find Leads. The businesses Scout saves show up here."
      />
    );
  }

  // A score or contact is always newer than its lead, so rows older than the
  // oldest lead shown are not needed.
  const [scores, contacts] = await Promise.all([
    readAll((from, to) =>
      supabase
        .from("scores")
        .select("lead_id, total, band")
        .gte("created_at", oldest.created_at)
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
    readAll((from, to) =>
      supabase
        .from("contacts")
        .select("lead_id, full_name, role, email, phone, verify_status")
        .gte("created_at", oldest.created_at)
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
  ]);

  const scoreOf = new Map((scores ?? []).map((row) => [row.lead_id, row]));
  const contactsOf = new Map<string, ContactForList[]>();
  for (const row of contacts ?? []) {
    const list = contactsOf.get(row.lead_id);
    if (list) list.push(row);
    else contactsOf.set(row.lead_id, [row]);
  }

  const leads: LeadListItem[] = data.map((lead) => {
    const score = scoreOf.get(lead.id);
    return {
      id: lead.id,
      name: lead.name,
      domain: lead.domain,
      websiteHref: httpUrl(lead.website),
      city: lead.city,
      countryName: countryName(lead.country),
      source: lead.source,
      status: lead.status,
      score: score ? { total: score.total, band: score.band } : null,
      contact: bestContact(lead, contactsOf.get(lead.id) ?? []),
    };
  });

  return (
    <>
      {scores === null || contacts === null ? (
        <LoadError what="the scores and contacts of your leads" />
      ) : null}
      <LeadsTable
        leads={leads}
        total={count ?? leads.length}
        costs={{
          enrich: getMission("enrich")?.costCapUsd ?? 0,
          assess: getMission("assess")?.costCapUsd ?? 0,
        }}
      />
    </>
  );
}
