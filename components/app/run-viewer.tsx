"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import type { RunStatus } from "@/lib/database.types";
import { formatDuration, formatUsd } from "@/lib/format";
import {
  missionName,
  statusLabel,
  toolLabel,
  type RunStepView,
  type RunView,
} from "@/lib/run-view";

export type RunEnd = {
  runId: string;
  status: "done" | "failed" | "step_limit" | "cost_cap";
};

type RunViewerProps = {
  runId: string;
  /** Called once when the run stops while this viewer is open. */
  onEnd?: (end: RunEnd) => void;
};

const POLL_MS = 2_000;
const MAX_RETRY_MS = 15_000;
const REQUEST_TIMEOUT_MS = 15_000;
/** A run that ended this recently, before the first poll, still counts as new. */
const JUST_ENDED_MS = 20_000;

type Problem =
  | { kind: "retrying" }
  /** Asking again will not help. */
  | { kind: "stopped"; message: string };

/** A live view of one run. It asks the server every 2 seconds until it ends. */
export function RunViewer({ runId, onEnd }: RunViewerProps) {
  // The key gives every run a fresh viewer, so nothing is left from the last one.
  return <Viewer key={runId} runId={runId} onEnd={onEnd} />;
}

function justEnded(view: RunView): boolean {
  return (
    view.finishedAt !== null &&
    Date.parse(view.serverNow) - Date.parse(view.finishedAt) < JUST_ENDED_MS
  );
}

function endStatus(status: RunStatus): RunEnd["status"] {
  // Still "running" here means the run was cut off.
  return status === "running" ? "failed" : status;
}

function Viewer({ runId, onEnd }: RunViewerProps) {
  const [view, setView] = useState<RunView | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  // Next.js can hide this page and show it again, which runs the effect again.
  // These two make sure a finished run stays finished and onEnd runs once.
  const finished = useRef(false);
  const seenRunning = useRef(false);

  const handleEnd = useEffectEvent((end: RunEnd) => onEnd?.(end));

  useEffect(() => {
    if (finished.current) return;

    const closed = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let steps: RunStepView[] = [];
    let failures = 0;

    // The next poll is planned only when this one is over: no overlaps.
    function next(delay: number) {
      timer = setTimeout(poll, delay);
    }

    function retry() {
      failures += 1;
      setProblem({ kind: "retrying" });
      next(Math.min(POLL_MS * 2 ** failures, MAX_RETRY_MS));
    }

    async function poll() {
      const after = steps.at(-1)?.stepNo ?? 0;
      let latest: RunView;
      try {
        const response = await fetch(
          `/api/runs/${encodeURIComponent(runId)}?after=${after}`,
          {
            cache: "no-store",
            signal: AbortSignal.any([
              closed.signal,
              AbortSignal.timeout(REQUEST_TIMEOUT_MS),
            ]),
          },
        );
        if (closed.signal.aborted) return;
        if (response.status === 401 || response.status === 404) {
          setProblem({
            kind: "stopped",
            message:
              response.status === 401
                ? "You are logged out. Log in again to see this run."
                : "This run was not found.",
          });
          return;
        }
        if (!response.ok) return retry();
        latest = (await response.json()) as RunView;
      } catch {
        if (!closed.signal.aborted) retry();
        return;
      }
      if (closed.signal.aborted) return;

      failures = 0;
      steps = [...steps, ...latest.steps];
      setProblem(null);
      setView({ ...latest, steps });

      if (latest.status === "running" && !latest.cutOff) {
        seenRunning.current = true;
        next(POLL_MS);
        return;
      }
      finished.current = true;
      if (seenRunning.current || justEnded(latest)) {
        handleEnd({ runId, status: endStatus(latest.status) });
      }
    }

    void poll();
    return () => {
      closed.abort();
      clearTimeout(timer);
    };
  }, [runId]);

  if (!view) {
    return problem?.kind === "stopped" ? (
      <p role="alert" className="text-sm text-destructive">
        {problem.message}
      </p>
    ) : (
      <div className="flex flex-col gap-3">
        <div
          className="flex flex-col gap-3"
          role="status"
          aria-label="Loading the run"
          aria-busy="true"
        >
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-4 w-56" />
          <Skeleton className="h-16 w-full" />
        </div>
        {problem ? <Retrying /> : null}
      </div>
    );
  }

  const running = view.status === "running" && !view.cutOff;
  const status = statusLabel(view.status, view.cutOff);
  const tookMs =
    Date.parse(view.finishedAt ?? view.serverNow) - Date.parse(view.startedAt);

  return (
    <div className="flex min-w-0 flex-col gap-5 text-sm">
      {/* Read aloud only when the status changes, not on every poll. */}
      <p role="status" className="sr-only">
        {missionName(view.mission)}: {status.label}
      </p>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base font-medium">{missionName(view.mission)}</h3>
          <Badge variant={status.variant}>
            {running ? (
              <span
                className="size-1.5 rounded-full bg-current motion-safe:animate-pulse"
                aria-hidden="true"
              />
            ) : null}
            {status.label}
          </Badge>
        </div>
        <dl className="flex flex-wrap gap-x-6 gap-y-2">
          <Fact label="Steps" value={String(view.steps.length)} />
          <Fact label="AI tool calls" value={String(view.toolCalls)} />
          <Fact label="Cost" value={formatUsd(view.costUsd)} />
          {view.cutOff ? null : (
            <Fact
              label={running ? "Running for" : "Took"}
              value={formatDuration(tookMs)}
            />
          )}
        </dl>
        {view.cutOff ? (
          <p className="text-destructive">
            This run was cut off by the server before it could finish. What it
            saved so far is kept. You can start a new run.
          </p>
        ) : null}
        {view.error ? (
          <p
            className={
              view.status === "failed"
                ? "wrap-anywhere text-destructive"
                : "wrap-anywhere text-muted-foreground"
            }
          >
            {view.error}
          </p>
        ) : null}
        {view.summary ? (
          <p className="rounded-lg bg-muted p-3 wrap-anywhere">
            {view.summary}
          </p>
        ) : null}
        {problem?.kind === "stopped" ? (
          <p role="alert" className="text-destructive">
            {problem.message}
          </p>
        ) : problem ? (
          <Retrying />
        ) : null}
      </div>

      {view.steps.length > 0 ? (
        <ol aria-label="Steps" className="flex flex-col">
          {view.steps.map((step) => (
            <Step key={step.stepNo} step={step} />
          ))}
        </ol>
      ) : (
        <p className="text-muted-foreground">
          {running
            ? "Scout is getting started. Steps show up here as they happen."
            : "No steps were recorded for this run."}
        </p>
      )}
      {running && view.steps.length > 0 ? (
        <p className="text-muted-foreground">Working on the next step…</p>
      ) : null}
    </div>
  );
}

function Retrying() {
  return (
    <p className="text-sm text-muted-foreground">
      Could not reach Scout. Trying again…
    </p>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium tabular-nums">{value}</dd>
    </div>
  );
}

function stepTime(ms: number): string {
  return ms < 10_000 ? `${(ms / 1000).toFixed(1)} s` : formatDuration(ms);
}

/** Every text here can come from the web, so it is shown as plain text only. */
function Step({ step }: { step: RunStepView }) {
  return (
    <li className="flex gap-3 border-l pb-5 pl-4 last:pb-0">
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium tabular-nums">
        {step.stepNo}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium">{toolLabel(step.tool)}</span>
          {step.tool ? (
            <code className="text-xs text-muted-foreground">{step.tool}</code>
          ) : null}
          {step.status === "refused" ? (
            <Badge variant="outline">Refused</Badge>
          ) : step.status === "error" ? (
            <Badge variant="destructive">Failed</Badge>
          ) : null}
          <span className="ml-auto text-xs text-muted-foreground tabular-nums">
            {[
              step.ms !== null ? stepTime(step.ms) : null,
              step.costUsd > 0 ? formatUsd(step.costUsd) : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>
        {step.input ? (
          <p className="text-xs wrap-anywhere whitespace-pre-wrap text-muted-foreground">
            {step.input}
          </p>
        ) : null}
        {step.error ? (
          <p
            className={
              step.status === "error"
                ? "text-xs wrap-anywhere whitespace-pre-wrap text-destructive"
                : "text-xs wrap-anywhere whitespace-pre-wrap text-muted-foreground"
            }
          >
            {step.error}
          </p>
        ) : null}
        {step.result ? (
          <p className="rounded-md bg-muted/60 p-2 text-xs wrap-anywhere whitespace-pre-wrap">
            {step.result}
          </p>
        ) : null}
      </div>
    </li>
  );
}
