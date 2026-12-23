"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { RunPanel } from "@/components/app/run-panel";
import { Badge } from "@/components/ui/badge";
import type { StatusLabel } from "@/lib/run-view";

/** One run, already turned into text on the server. */
export type LeadRunItem = {
  id: string;
  mission: string;
  status: StatusLabel;
  started: string;
  cost: string;
};

export function LeadRuns({ runs }: { runs: LeadRunItem[] }) {
  const router = useRouter();
  const [open, setOpen] = useState<LeadRunItem | null>(null);

  if (runs.length === 0) {
    return (
      <p className="text-muted-foreground">
        No runs yet. They show up here after you press a button above.
      </p>
    );
  }

  return (
    <>
      <ul className="flex flex-col divide-y">
        {runs.map((run) => (
          <li key={run.id}>
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => setOpen(run)}
              className="flex w-full cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-1 py-2.5 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span className="font-medium">{run.mission}</span>
              <Badge variant={run.status.variant}>{run.status.label}</Badge>
              <span className="text-muted-foreground">{run.started}</span>
              <span className="ml-auto text-muted-foreground tabular-nums">
                {run.cost}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <RunPanel
        runId={open?.id ?? null}
        title={open?.mission ?? "Run"}
        onClose={() => setOpen(null)}
        onEnd={() => router.refresh()}
      />
    </>
  );
}
