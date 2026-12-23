"use client";

import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { StatusLabel } from "@/lib/run-view";

/** One row, already turned into text on the server. */
export type RunListItem = {
  id: string;
  mission: string;
  status: StatusLabel;
  started: string;
  toolCalls: number;
  cost: string;
  took: string;
};

function openRun(id: string) {
  // Only the address changes: the page does not load again, and Back closes it.
  window.history.pushState(null, "", `/runs?run=${encodeURIComponent(id)}`);
}

export function RunsTable({ runs }: { runs: RunListItem[] }) {
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Mission</TableHead>
            <TableHead>Started</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>AI tool calls</TableHead>
            <TableHead>Cost</TableHead>
            <TableHead>Took</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {runs.map((run) => (
            <TableRow
              key={run.id}
              className="cursor-pointer"
              onClick={() => openRun(run.id)}
            >
              <TableCell>
                {/* For the keyboard: its click reaches the row, which opens the run. */}
                <button
                  type="button"
                  aria-haspopup="dialog"
                  aria-label={`${run.mission}, ${run.started}: open run details`}
                  className="cursor-pointer rounded-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {run.mission}
                </button>
              </TableCell>
              <TableCell className="text-muted-foreground">
                {run.started}
              </TableCell>
              <TableCell>
                <Badge variant={run.status.variant}>{run.status.label}</Badge>
              </TableCell>
              <TableCell className="tabular-nums">{run.toolCalls}</TableCell>
              <TableCell className="tabular-nums">{run.cost}</TableCell>
              <TableCell className="tabular-nums">{run.took}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
