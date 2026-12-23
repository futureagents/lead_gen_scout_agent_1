import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { RunRow } from "@/lib/database.types";
import {
  FILTER_LABELS,
  MAIN_REASONS,
  readDemandStats,
  totalFiltered,
  type FilterReason,
} from "@/lib/demand/stats";
import { formatCount, timeAgo } from "@/lib/format";

/** What the last finished Demand Watch run found, and why items were left out. */
export function RunSummary({
  run,
  now,
}: {
  run: Pick<RunRow, "status" | "stats" | "error" | "started_at">;
  now: number;
}) {
  const stats = readDemandStats(run.stats);
  const reasons = stats
    ? (Object.keys(FILTER_LABELS) as FilterReason[]).filter(
        (key) => MAIN_REASONS.includes(key) || stats.filtered[key] > 0,
      )
    : [];

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Last run</h2>
        </CardTitle>
        <CardDescription>
          Started {timeAgo(run.started_at, now)}
          {run.status === "done" ? "" : ". It stopped early."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {run.error ? (
          <p className="text-sm text-destructive">{run.error}</p>
        ) : null}
        {stats ? (
          <>
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Total label="Found" value={stats.found} />
              <Total
                label="Filtered out"
                value={totalFiltered(stats.filtered)}
              />
              <Total label="Saved" value={stats.saved} />
              <Total label="Would alert" value={stats.would_alert} />
            </dl>
            <div className="flex flex-col gap-2 border-t pt-3">
              <h3 className="text-sm font-medium">Why items were left out</h3>
              <dl className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
                {reasons.map((key) => (
                  <div key={key} className="flex gap-1.5">
                    <dt className="text-muted-foreground">
                      {FILTER_LABELS[key]}
                    </dt>
                    <dd className="font-medium tabular-nums">
                      {formatCount(stats.filtered[key])}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
            {stats.searches_failed > 0 ? (
              <p className="text-sm text-muted-foreground">
                {stats.searches_failed} of {stats.searches} searches did not
                work, so some posts may be missing.
              </p>
            ) : null}
          </>
        ) : run.error ? null : (
          <p className="text-sm text-muted-foreground">
            This run has no counts.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function Total({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums">
        {formatCount(value)}
      </dd>
    </div>
  );
}
