"use client";

import { Radar } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { RunPanel } from "@/components/app/run-panel";
import { useMission } from "@/components/app/use-mission";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

const CHECK_EVERY_MS = 5_000;
/** A run is cut off by the server after 5 minutes, so stop waiting after this. */
const GIVE_UP_MS = 6 * 60 * 1000;

/** Starts the agent and shows it working in the side panel. */
export function RunDemandWatch() {
  const router = useRouter();
  const mission = useMission("demand-watch");
  // The run whose panel was closed before it ended.
  const [background, setBackground] = useState<string | null>(null);
  const [endedRunId, setEndedRunId] = useState<string | null>(null);

  // With the panel closed nothing else watches the run, so check on it here
  // and refresh the page when it is over.
  useEffect(() => {
    if (!background) return;
    const done = () => {
      setBackground(null);
      router.refresh();
    };
    const timer = setInterval(async () => {
      const { data } = await createClient()
        .from("runs")
        .select("status")
        .eq("id", background)
        .maybeSingle();
      if (data && data.status !== "running") done();
    }, CHECK_EVERY_MS);
    const giveUp = setTimeout(done, GIVE_UP_MS);
    return () => {
      clearInterval(timer);
      clearTimeout(giveUp);
    };
  }, [background, router]);

  return (
    <div className="flex flex-col gap-2 sm:items-end">
      <Button
        className="w-full sm:w-auto"
        disabled={mission.starting}
        onClick={() => void mission.start()}
      >
        <Radar aria-hidden="true" />
        {mission.starting ? "Starting…" : "Run Demand Watch"}
      </Button>
      {mission.error ? (
        <p role="alert" className="max-w-xs text-sm text-destructive">
          {mission.error}
        </p>
      ) : null}
      {background ? (
        <p role="status" className="text-sm text-muted-foreground">
          Scout is still working. This page updates when it is done.
        </p>
      ) : null}
      <RunPanel
        runId={mission.runId}
        title="Demand Watch"
        onClose={() => {
          if (mission.runId !== endedRunId) setBackground(mission.runId);
          mission.close();
        }}
        onEnd={(end) => {
          setEndedRunId(end.runId);
          router.refresh();
        }}
      />
    </div>
  );
}
