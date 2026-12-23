import { Settings } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { OpportunityBoard } from "@/components/app/opportunities/opportunity-board";
import { RunDemandWatch } from "@/components/app/opportunities/run-demand-watch";
import { RunSummary } from "@/components/app/opportunities/run-summary";
import type {
  OpportunityCardData,
  OpportunityList,
} from "@/components/app/opportunities/types";
import { EmptyState, LoadError, PageHeader } from "@/components/app/page-parts";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth";
import type {
  AlertRow,
  OpportunityRow,
  OpportunityStatus,
} from "@/lib/database.types";
import { demandSetupProblem } from "@/lib/demand/options";
import { formatCount, requestTime, timeAgo } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Opportunities · Scout" };

const PAGE_LIMIT = 100;

export default function OpportunitiesPage() {
  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <PageHeader
          title="Opportunities"
          description="People asking right now for something you build. Best matches first."
        />
        <RunDemandWatch />
      </div>
      <Suspense fallback={<OpportunitiesSkeleton />}>
        <LastRun />
        <Opportunities />
      </Suspense>
    </>
  );
}

/** Setup help, or the counts of the last finished run. */
async function LastRun() {
  const user = await requireUser();
  const supabase = await createClient();
  const [profile, run] = await Promise.all([
    supabase
      .from("profiles")
      .select("services, demand_keywords")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("runs")
      .select("status, stats, error, started_at")
      .eq("user_id", user.id)
      .eq("mission", "demand_watch")
      .neq("status", "running")
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const problem = profile.data ? demandSetupProblem(profile.data) : null;
  return (
    <>
      {problem ? (
        <EmptyState
          icon={Settings}
          title="Tell Scout what to look for"
          description={problem}
          action={
            <Link href="/settings" className={buttonVariants()}>
              Open Settings
            </Link>
          }
        />
      ) : null}
      {run.error ? (
        <LoadError what="the last run" />
      ) : run.data ? (
        <RunSummary run={run.data} now={requestTime()} />
      ) : null}
    </>
  );
}

// One text, so Supabase can work out the row type from it.
const COLUMNS =
  "id, source, url, title, project_type, budget_min_amount, budget_max_amount, budget_currency, budget_min_usd_equivalent, budget_max_usd_equivalent, bid_count, posted_at, posted_at_estimated, fit_score, budget_score, freshness_score, competition_score, clarity_score, score_total, why_it_fits, suggested_opening, red_flags, status";

type CardRow = Pick<
  OpportunityRow,
  | "id"
  | "source"
  | "url"
  | "title"
  | "project_type"
  | "budget_min_amount"
  | "budget_max_amount"
  | "budget_currency"
  | "budget_min_usd_equivalent"
  | "budget_max_usd_equivalent"
  | "bid_count"
  | "posted_at"
  | "posted_at_estimated"
  | "fit_score"
  | "budget_score"
  | "freshness_score"
  | "competition_score"
  | "clarity_score"
  | "score_total"
  | "why_it_fits"
  | "suggested_opening"
  | "red_flags"
  | "status"
>;

type CardAlert = Pick<AlertRow, "opportunity_id" | "reason" | "created_at">;

function range(
  min: number | null,
  max: number | null,
  show: (amount: number) => string,
): string {
  const amounts = [min, max]
    .filter((amount): amount is number => amount !== null)
    .map((amount) => show(Number(amount)));
  return [...new Set(amounts)].join(" to ");
}

const dollars = (amount: number) => `$${formatCount(Math.round(amount))}`;

function budgetTexts(row: CardRow): {
  budget: string;
  budgetUsd: string | null;
} {
  const { budget_min_amount: min, budget_max_amount: max } = row;
  if (min === null && max === null) {
    return { budget: "Not given", budgetUsd: null };
  }
  const per = row.project_type === "hourly" ? " per hour" : "";
  if (row.budget_currency === "USD") {
    return { budget: `${range(min, max, dollars)} USD${per}`, budgetUsd: null };
  }
  const usd = range(
    row.budget_min_usd_equivalent,
    row.budget_max_usd_equivalent,
    dollars,
  );
  return {
    budget: `${range(min, max, formatCount)} ${row.budget_currency ?? ""}${per}`,
    budgetUsd: usd ? `About ${usd} USD${per}` : "USD amount not known",
  };
}

function toCard(
  row: CardRow,
  vote: 1 | -1 | null,
  alert: CardAlert | undefined,
  now: number,
): OpportunityCardData {
  const age = timeAgo(row.posted_at, now);
  return {
    id: row.id,
    title: row.title,
    source: row.source,
    status: row.status,
    url: /^https?:\/\//i.test(row.url) ? row.url : null,
    posted: !age
      ? "Posting date not known"
      : row.posted_at_estimated
        ? `Posted about ${age} (estimate)`
        : `Posted ${age}`,
    ...budgetTexts(row),
    bids:
      row.bid_count !== null
        ? formatCount(row.bid_count)
        : row.source === "reddit"
          ? "Reddit has no bids"
          : "Not given",
    score: row.score_total,
    parts: [
      { label: "Fit with your services", points: row.fit_score, max: 40 },
      { label: "Budget", points: row.budget_score, max: 20 },
      { label: "Freshness", points: row.freshness_score, max: 15 },
      { label: "Fewer bids", points: row.competition_score, max: 15 },
      { label: "Clear brief", points: row.clarity_score, max: 10 },
    ],
    why: row.why_it_fits,
    opening: row.suggested_opening,
    redFlags: row.red_flags,
    vote,
    alert: alert
      ? { when: timeAgo(alert.created_at, now), reason: alert.reason }
      : null,
  };
}

async function Opportunities() {
  const user = await requireUser();
  const supabase = await createClient();

  const byStatus = (status: OpportunityStatus) =>
    supabase
      .from("opportunities")
      .select(COLUMNS, { count: "exact" })
      .eq("user_id", user.id)
      .eq("verdict", "match")
      .eq("status", status)
      .order("score_total", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(PAGE_LIMIT);

  const [fresh, saved, dismissed, votes, alerts] = await Promise.all([
    byStatus("new"),
    byStatus("saved"),
    byStatus("dismissed"),
    supabase
      .from("feedback")
      .select("opportunity_id, vote")
      .eq("user_id", user.id)
      .not("opportunity_id", "is", null)
      .order("updated_at", { ascending: false })
      .limit(1000),
    supabase
      .from("alerts")
      .select("opportunity_id, reason, created_at", { count: "exact" })
      .eq("user_id", user.id)
      .eq("status", "would_send")
      .not("opportunity_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(PAGE_LIMIT),
  ]);
  if (
    fresh.error ||
    saved.error ||
    dismissed.error ||
    votes.error ||
    alerts.error
  ) {
    return <LoadError what="your opportunities" />;
  }

  const alertIds = alerts.data.flatMap((a) =>
    a.opportunity_id ? [a.opportunity_id] : [],
  );
  const alerted = alertIds.length
    ? await supabase
        .from("opportunities")
        .select(COLUMNS)
        .eq("user_id", user.id)
        .in("id", alertIds)
    : { data: [], error: null };
  if (alerted.error) return <LoadError what="your alerts" />;

  const now = requestTime();
  const voteOf = new Map(votes.data.map((v) => [v.opportunity_id, v.vote]));
  const alertOf = new Map(alerts.data.map((a) => [a.opportunity_id, a]));
  const card = (row: CardRow) =>
    toCard(row, voteOf.get(row.id) ?? null, alertOf.get(row.id), now);
  const list = (query: {
    data: CardRow[];
    count: number | null;
  }): OpportunityList => ({
    items: query.data.map(card),
    total: query.count ?? query.data.length,
  });

  // Newest alert first.
  const alertedById = new Map(alerted.data.map((row) => [row.id, row]));
  const alertCards = alertIds.flatMap((id) => {
    const row = alertedById.get(id);
    return row ? [card(row)] : [];
  });

  return (
    <OpportunityBoard
      lists={{
        new: list(fresh),
        saved: list(saved),
        dismissed: list(dismissed),
        alerts: {
          items: alertCards,
          total: alerts.count ?? alertCards.length,
        },
      }}
    />
  );
}

function OpportunitiesSkeleton() {
  return (
    <div
      className="flex flex-col gap-6"
      role="status"
      aria-label="Loading your opportunities"
      aria-busy="true"
    >
      <Skeleton className="h-40 w-full rounded-xl" />
      <Skeleton className="h-8 w-full sm:w-80" />
      {Array.from({ length: 3 }, (_, i) => (
        <Skeleton key={i} className="h-64 w-full rounded-xl" />
      ))}
    </div>
  );
}
