"use client";

import { Ban, Gauge, UserSearch } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { markLeadsDoNotContact } from "@/app/(app)/leads/actions";
import {
  useBulkRun,
  type BulkLead,
  type BulkMission,
  type BulkProgress,
} from "@/components/app/leads/use-bulk-run";
import { Button } from "@/components/ui/button";

/** The most one lead can cost in AI, in USD. From the mission settings. */
export type BulkCosts = Record<BulkMission, number>;

const DOING: Record<BulkMission, string> = {
  enrich: "Finding contacts",
  assess: "Scoring",
};

const leadCount = (count: number) =>
  `${count} ${count === 1 ? "lead" : "leads"}`;

export function BulkActions({
  selected,
  costs,
  onClear,
}: {
  selected: BulkLead[];
  costs: BulkCosts;
  onClear: () => void;
}) {
  const router = useRouter();
  const bulk = useBulkRun(() => router.refresh());
  const [stopping, setStopping] = useState(false);
  // The leads the user was asked about. A changed selection asks again.
  const [confirming, setConfirming] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    kind: "done" | "error";
    text: string;
  } | null>(null);
  const [hiding, startHiding] = useTransition();

  const running = bulk.progress?.running ?? false;
  const busy = running || hiding;
  const count = selected.length;
  const selectionKey = selected.map((lead) => lead.id).join();
  const asking = count > 0 && confirming === selectionKey;

  function run(mission: BulkMission) {
    setNotice(null);
    setConfirming(null);
    setStopping(false);
    void bulk.start(mission, selected);
  }

  function hide() {
    setNotice(null);
    startHiding(async () => {
      try {
        const result = await markLeadsDoNotContact(
          selected.map((lead) => lead.id),
        );
        if ("error" in result) {
          setNotice({ kind: "error", text: result.error });
          return;
        }
        setNotice({
          kind: "done",
          text: `${leadCount(result.hidden)} moved to Do Not Contact.`,
        });
        setConfirming(null);
        onClear();
      } catch {
        setNotice({
          kind: "error",
          text: "That did not work. Check your connection and try again.",
        });
      }
    });
  }

  return (
    <div className="flex flex-col gap-3 empty:hidden">
      {count > 0 ? (
        <div
          role="group"
          aria-label="Actions for the selected leads"
          className="flex flex-col gap-3 rounded-xl border bg-card p-3 text-sm"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-2 font-medium" aria-live="polite">
              {count} selected
            </span>
            <Button size="sm" disabled={busy} onClick={() => run("enrich")}>
              <UserSearch aria-hidden="true" />
              Find contacts
            </Button>
            <Button size="sm" disabled={busy} onClick={() => run("assess")}>
              <Gauge aria-hidden="true" />
              Score
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={busy}
              aria-expanded={asking}
              onClick={() => setConfirming(asking ? null : selectionKey)}
            >
              <Ban aria-hidden="true" />
              Do not contact
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={hiding}
              onClick={onClear}
            >
              Clear
            </Button>
          </div>
          <p className="text-muted-foreground">
            AI cost for {leadCount(count)}: up to $
            {(count * costs.enrich).toFixed(2)} to find contacts, up to $
            {(count * costs.assess).toFixed(2)} to score. Your daily cost cap
            still applies. Find contacts also uses Hunter and ZeroBounce
            credits.
          </p>
          {asking ? (
            <div
              role="group"
              aria-label="Confirm do not contact"
              className="flex flex-col gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3"
            >
              <p>
                Hide {leadCount(count)} everywhere? Scout will not show them,
                work on them or save their websites again. You can undo this
                only from each lead&apos;s own page.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={busy}
                  onClick={hide}
                >
                  {hiding ? "Hiding…" : `Yes, hide ${leadCount(count)}`}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={hiding}
                  onClick={() => setConfirming(null)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {notice ? (
        <p
          role={notice.kind === "error" ? "alert" : "status"}
          className={
            notice.kind === "error"
              ? "text-sm text-destructive"
              : "text-sm font-medium"
          }
        >
          {notice.text}
        </p>
      ) : null}

      {bulk.progress ? (
        <Progress
          progress={bulk.progress}
          stopping={stopping}
          onStop={() => {
            setStopping(true);
            bulk.stop();
          }}
          onDismiss={bulk.dismiss}
        />
      ) : null}
    </div>
  );
}

function Progress({
  progress,
  stopping,
  onStop,
  onDismiss,
}: {
  progress: BulkProgress;
  stopping: boolean;
  onStop: () => void;
  onDismiss: () => void;
}) {
  const { running, done, total, current, problems, stopped } = progress;
  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-card p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="font-medium">
          {DOING[progress.mission]}: {done} of {total} done
          {running && current ? (
            <span className="font-normal text-muted-foreground">
              {" "}
              · now {current}
            </span>
          ) : null}
        </p>
        {running ? (
          <Button
            size="sm"
            variant="outline"
            disabled={stopping}
            onClick={onStop}
          >
            {stopping ? "Stopping after this lead…" : "Stop after this lead"}
          </Button>
        ) : (
          <Button size="sm" variant="outline" onClick={onDismiss}>
            Close
          </Button>
        )}
      </div>
      <div
        role="progressbar"
        aria-label={DOING[progress.mission]}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        className="h-1.5 overflow-hidden rounded-full bg-secondary/50"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width]"
          style={{ width: `${(done / total) * 100}%` }}
        />
      </div>
      {running ? (
        <p className="text-muted-foreground">
          Keep this page open. If you leave it, the leads that have not started
          are skipped.
        </p>
      ) : null}
      {stopped ? (
        <p>
          Stopped early. {stopped} {leadCount(total - done)} not started.
        </p>
      ) : null}
      {problems.length > 0 ? (
        <ul className="flex flex-col gap-1 text-destructive">
          {problems.map((problem) => (
            <li key={problem.id} className="wrap-anywhere">
              {problem.name}: {problem.message}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
