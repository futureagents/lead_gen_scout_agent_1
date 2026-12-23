import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { ContactsCard } from "@/components/app/lead/contacts-card";
import { ExternalLink } from "@/components/app/lead/external-link";
import { HiddenLead } from "@/components/app/lead/hidden-lead";
import { LeadActions } from "@/components/app/lead/lead-actions";
import { LeadRuns } from "@/components/app/lead/lead-runs";
import { BandBadge, ScoreCard } from "@/components/app/lead/score-card";
import { SignalsCard } from "@/components/app/lead/signals-card";
import { LoadError } from "@/components/app/page-parts";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth";
import { countryName } from "@/lib/countries";
import type { LeadStatus } from "@/lib/database.types";
import { formatUsd, requestTime, timeAgo } from "@/lib/format";
import { isCutOff, missionName, statusLabel } from "@/lib/run-view";
import { currentSignals } from "@/lib/scoring";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Lead · Scout" };

const STATUS_NAMES: Record<LeadStatus, string> = {
  new: "New",
  enriched: "Contacts checked",
  scored: "Scored",
};

export default function LeadPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <>
      <Link
        href="/leads"
        className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        All leads
      </Link>
      <Suspense fallback={<LeadSkeleton />}>
        <Lead params={params} />
      </Suspense>
    </>
  );
}

async function Lead({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireUser();
  if (!z.uuid().safeParse(id).success) notFound();

  const supabase = await createClient();
  const [leadQuery, contacts, signals, score, runs] = await Promise.all([
    supabase.from("leads").select("*").eq("id", id).maybeSingle(),
    supabase
      .from("contacts")
      .select("*")
      .eq("lead_id", id)
      .order("created_at", { ascending: true }),
    supabase
      .from("signals")
      .select("*")
      .eq("lead_id", id)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase.from("scores").select("*").eq("lead_id", id).maybeSingle(),
    supabase
      .from("runs")
      .select("id, mission, status, cost_usd, started_at")
      .eq("lead_id", id)
      .order("started_at", { ascending: false })
      .limit(20),
  ]);

  if (leadQuery.error) return <LoadError what="this lead" />;
  const lead = leadQuery.data;
  if (!lead) notFound();
  if (lead.do_not_contact_at) {
    return <HiddenLead leadId={lead.id} name={lead.name} />;
  }

  const now = requestTime();
  const runRows = runs.data ?? [];
  const place = [lead.city, countryName(lead.country)]
    .filter(Boolean)
    .join(", ");

  return (
    <>
      <header className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="min-w-0 text-2xl font-semibold break-words">
              {lead.name}
            </h1>
            {score.data ? <BandBadge band={score.data.band} /> : null}
            <Badge variant="outline">{STATUS_NAMES[lead.status]}</Badge>
          </div>
          <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <ExternalLink href={lead.website}>{lead.domain}</ExternalLink>
            <span>{place}</span>
            {lead.niche ? <span>{lead.niche}</span> : null}
          </p>
        </div>
        <LeadActions
          leadId={lead.id}
          working={runRows.some(
            (run) => run.status === "running" && !isCutOff(run, now),
          )}
        />
      </header>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Next best step</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {score.error ? (
            <LoadError what="the next step" />
          ) : score.data?.next_best_step ? (
            <p className="text-base">{score.data.next_best_step}</p>
          ) : (
            <p className="text-muted-foreground">
              {score.data
                ? "Scout found no clear sign to build a pitch on."
                : "Score this lead to see what to pitch first."}
            </p>
          )}
        </CardContent>
      </Card>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        {score.error ? (
          <LoadError what="the score" />
        ) : (
          <ScoreCard score={score.data} />
        )}
        <div className="flex min-w-0 flex-col gap-6">
          {contacts.error ? (
            <LoadError what="the contacts" />
          ) : (
            <ContactsCard
              contacts={contacts.data}
              phones={lead.phones}
              emails={lead.emails}
              searched={lead.status !== "new"}
            />
          )}
          {signals.error || score.error ? (
            <LoadError what="the signals" />
          ) : (
            <SignalsCard
              signals={currentSignals(signals.data, score.data, now)}
              scored={score.data !== null}
              now={now}
            />
          )}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Runs for this lead</h2>
          </CardTitle>
          <CardDescription>
            Open a run to see each step and what it cost.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {runs.error ? (
            <LoadError what="the runs" />
          ) : (
            <LeadRuns
              runs={runRows.map((run) => ({
                id: run.id,
                mission: missionName(run.mission),
                status: statusLabel(run.status, isCutOff(run, now)),
                started: timeAgo(run.started_at, now),
                cost: formatUsd(Number(run.cost_usd)),
              }))}
            />
          )}
        </CardContent>
      </Card>
    </>
  );
}

function LeadSkeleton() {
  return (
    <div
      className="flex flex-col gap-6"
      role="status"
      aria-label="Loading this lead"
      aria-busy="true"
    >
      <div className="flex flex-col gap-3">
        <Skeleton className="h-8 w-64 max-w-full" />
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-8 w-72 max-w-full" />
      </div>
      <Skeleton className="h-24 w-full rounded-xl" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Skeleton className="h-72 w-full rounded-xl" />
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    </div>
  );
}
