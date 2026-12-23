"use client";

import { useEffect, useRef, useState } from "react";

import type { RunView } from "@/lib/run-view";

export type BulkMission = "enrich" | "assess";
export type BulkLead = { id: string; name: string };

export type BulkProgress = {
  mission: BulkMission;
  running: boolean;
  total: number;
  /** Leads that are over, with or without a problem. */
  done: number;
  /** The lead being worked on now. */
  current: string | null;
  problems: { id: string; name: string; message: string }[];
  /** Why the leads that are left were not started. */
  stopped: string | null;
};

const POLL_MS = 3_000;
/** The server cuts a run off after 6 minutes, so this is only a safety net. */
const GIVE_UP_MS = 7 * 60 * 1000;
const MAX_POLL_FAILURES = 5;

type Outcome =
  | { kind: "ok" }
  /** Something is wrong with this lead. The next one can still work. */
  | { kind: "problem"; message: string }
  /** The next lead would end the same way. */
  | { kind: "stop"; message: string };

const LOGGED_OUT: Outcome = {
  kind: "stop",
  message: "You are logged out. Log in again to go on.",
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function runOne(mission: BulkMission, leadId: string): Promise<Outcome> {
  let runId: string;
  try {
    const response = await fetch(`/api/missions/${mission}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ leadId }),
    });
    if (response.status === 401) return LOGGED_OUT;
    const data = (await response.json()) as { runId?: string; error?: string };
    if (!response.ok || !data.runId) {
      return {
        kind: "problem",
        message: data.error ?? "The run could not start.",
      };
    }
    runId = data.runId;
  } catch {
    return {
      kind: "stop",
      message: "Scout could not be reached. Check your connection.",
    };
  }

  const giveUpAt = Date.now() + GIVE_UP_MS;
  let failures = 0;
  while (Date.now() < giveUpAt) {
    await wait(POLL_MS);
    let run: RunView;
    try {
      // Only the status is needed here, so ask for no steps.
      const response = await fetch(`/api/runs/${runId}?after=1000000`, {
        cache: "no-store",
      });
      if (response.status === 401) return LOGGED_OUT;
      if (!response.ok) throw new Error("No answer.");
      run = (await response.json()) as RunView;
      failures = 0;
    } catch {
      failures += 1;
      if (failures < MAX_POLL_FAILURES) continue;
      return {
        kind: "stop",
        message:
          "Scout could not be reached. The last run may still finish: see the Runs page.",
      };
    }
    if (run.cutOff) {
      return { kind: "problem", message: "The run was cut off by the server." };
    }
    if (run.status === "running") continue;
    if (run.status === "done") return { kind: "ok" };
    const message = run.error ?? "The run did not finish.";
    // The text comes from lib/agent/runAgent.ts.
    return run.status === "cost_cap" && message.startsWith("Daily cost cap")
      ? { kind: "stop", message }
      : { kind: "problem", message };
  }
  return { kind: "problem", message: "The run took too long." };
}

/** Runs one mission on several leads, one after the other, from this page. */
export function useBulkRun(onLeadDone: () => void) {
  const [progress, setProgress] = useState<BulkProgress | null>(null);
  const busy = useRef(false);
  const stopReason = useRef<string | null>(null);

  // Leaving the page must not keep spending in the background.
  useEffect(
    () => () => {
      stopReason.current ??= "You left the Leads page.";
    },
    [],
  );

  async function start(mission: BulkMission, leads: BulkLead[]) {
    if (busy.current || leads.length === 0) return;
    busy.current = true;
    stopReason.current = null;

    const state: BulkProgress = {
      mission,
      running: true,
      total: leads.length,
      done: 0,
      current: null,
      problems: [],
      stopped: null,
    };
    for (const lead of leads) {
      if (stopReason.current) break;
      state.current = lead.name;
      setProgress({ ...state });
      const outcome = await runOne(mission, lead.id);
      state.done += 1;
      if (outcome.kind !== "ok") {
        state.problems = [
          ...state.problems,
          { id: lead.id, name: lead.name, message: outcome.message },
        ];
      }
      if (outcome.kind === "stop") stopReason.current = outcome.message;
      onLeadDone();
    }
    busy.current = false;
    setProgress({
      ...state,
      running: false,
      current: null,
      stopped: state.done < state.total ? stopReason.current : null,
    });
  }

  /** The lead being worked on is finished first. */
  function stop() {
    stopReason.current ??= "You stopped it.";
  }

  return { progress, start, stop, dismiss: () => setProgress(null) };
}
