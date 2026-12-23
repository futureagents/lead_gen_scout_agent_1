"use client";

import { useRouter, useSearchParams } from "next/navigation";

import { RunPanel } from "@/components/app/run-panel";

/** Opens the run in /runs?run=<id>. Rows and other pages link to it that way. */
export function RunFromUrl() {
  const router = useRouter();
  const runId = useSearchParams().get("run") || null;

  return (
    <RunPanel
      runId={runId}
      title="Run details"
      onClose={() => window.history.replaceState(null, "", "/runs")}
      onEnd={() => router.refresh()}
    />
  );
}
