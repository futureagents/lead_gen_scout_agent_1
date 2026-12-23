// The numbers on the Dashboard, read with the signed-in user's own login
// (Row Level Security limits every query to their rows).
import "server-only";

import { createClient } from "@/lib/supabase/server";

export type DashboardStats = {
  /** Matches saved in the last 7 days. */
  opportunitiesThisWeek: number | null;
  leads: number | null;
  /** Leads scored Hot. Leads marked "do not contact" are not counted. */
  hotLeads: number | null;
  /** Run cost since midnight UTC, in US dollars. */
  spendTodayUsd: number | null;
  dailyCostCapUsd: number | null;
  /** True when the user has not said what they sell or who to look for. */
  needsSetup: boolean;
};

const PAGE_SIZE = 1000;
const MAX_PAGES = 20;
const ID_GROUP = 100;

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Adds up today's run costs. Reads in pages so no run is left out. */
async function spendSince(
  supabase: Supabase,
  sinceIso: string,
): Promise<number | null> {
  let total = 0;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const { data, error } = await supabase
      .from("runs")
      .select("cost_usd")
      .gte("started_at", sinceIso)
      .gt("cost_usd", 0)
      .order("started_at", { ascending: true })
      .order("id", { ascending: true })
      .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
    if (error) return null;
    for (const run of data) total += Number(run.cost_usd);
    if (data.length < PAGE_SIZE) return total;
  }
  return total;
}

/**
 * Leads scored Hot, without the hidden ("do not contact") ones. The types hold
 * no table relationships, so the hidden leads are read first and then taken
 * off the count.
 */
async function countHotLeads(supabase: Supabase): Promise<number | null> {
  const hidden: string[] = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const { data, error } = await supabase
      .from("leads")
      .select("id")
      .not("do_not_contact_at", "is", null)
      .order("id", { ascending: true })
      .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
    if (error) return null;
    hidden.push(...data.map((lead) => lead.id));
    if (data.length < PAGE_SIZE) break;
  }

  const hot = () =>
    supabase
      .from("scores")
      .select("id", { count: "exact", head: true })
      .eq("band", "hot");
  // The ids go in the request address, so they are sent in small groups.
  const groups: string[][] = [];
  for (let i = 0; i < hidden.length; i += ID_GROUP) {
    groups.push(hidden.slice(i, i + ID_GROUP));
  }
  // One score row per lead, so this counts leads.
  const [all, ...hiddenHot] = await Promise.all([
    hot(),
    ...groups.map((ids) => hot().in("lead_id", ids)),
  ]);
  if (all.error || hiddenHot.some((r) => r.error)) return null;
  return hiddenHot.reduce((n, r) => n - (r.count ?? 0), all.count ?? 0);
}

export async function getDashboardStats(now: Date): Promise<DashboardStats> {
  const supabase = await createClient();
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const midnightUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );

  const [opportunities, leads, hotLeads, spendTodayUsd, profile] =
    await Promise.all([
      supabase
        .from("opportunities")
        .select("id", { count: "exact", head: true })
        .eq("verdict", "match")
        .gte("created_at", weekAgo.toISOString()),
      supabase
        .from("leads")
        .select("id", { count: "exact", head: true })
        .is("do_not_contact_at", null),
      countHotLeads(supabase),
      spendSince(supabase, midnightUtc.toISOString()),
      supabase
        .from("profiles")
        .select("services, target_niches, daily_cost_cap_usd")
        .maybeSingle(),
    ]);

  return {
    opportunitiesThisWeek: opportunities.error
      ? null
      : (opportunities.count ?? 0),
    leads: leads.error ? null : (leads.count ?? 0),
    hotLeads,
    spendTodayUsd,
    dailyCostCapUsd: profile.data
      ? Number(profile.data.daily_cost_cap_usd)
      : null,
    needsSetup: profile.data
      ? profile.data.services.trim() === "" ||
        profile.data.target_niches.length === 0
      : false,
  };
}
