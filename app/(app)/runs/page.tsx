import { Activity } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import {
  EmptyState,
  LoadError,
  PageHeader,
  TableSkeleton,
} from "@/components/app/page-parts";
import { requireUser } from "@/lib/auth";
import { formatDuration, formatUsd, requestTime, timeAgo } from "@/lib/format";
import { isCutOff, missionName, statusLabel } from "@/lib/run-view";
import { createClient } from "@/lib/supabase/server";

import { RunFromUrl } from "./run-from-url";
import { RunsTable } from "./runs-table";

export const metadata: Metadata = { title: "Runs · Scout" };

export default function RunsPage() {
  return (
    <>
      <PageHeader
        title="Runs"
        description="Every time Scout worked, what it did and what it cost. Newest first. Click a run to see its steps."
      />
      <Suspense fallback={<TableSkeleton />}>
        <Runs />
      </Suspense>
      <Suspense fallback={null}>
        <RunFromUrl />
      </Suspense>
    </>
  );
}

async function Runs() {
  await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("runs")
    .select(
      "id, mission, status, step_count, cost_usd, started_at, finished_at",
    )
    .order("started_at", { ascending: false })
    .limit(50);

  if (error) return <LoadError what="your runs" />;
  if (data.length === 0) {
    return (
      <EmptyState
        icon={Activity}
        title="No runs yet"
        description="Each time Scout looks for requests or leads, the run is listed here with its steps and cost."
      />
    );
  }

  const now = requestTime();
  return (
    <RunsTable
      runs={data.map((run) => ({
        id: run.id,
        mission: missionName(run.mission),
        status: statusLabel(run.status, isCutOff(run, now)),
        started: timeAgo(run.started_at, now),
        toolCalls: run.step_count,
        cost: formatUsd(Number(run.cost_usd)),
        took: run.finished_at
          ? formatDuration(
              Date.parse(run.finished_at) - Date.parse(run.started_at),
            )
          : "",
      }))}
    />
  );
}
