"use client";

import { useLayoutEffect, useState } from "react";

import { RunViewer, type RunEnd } from "@/components/app/run-viewer";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

/** A side panel with the RunViewer in it. Closed when runId is null. */
export function RunPanel({
  runId,
  title,
  onClose,
  onEnd,
}: {
  runId: string | null;
  title: string;
  onClose: () => void;
  onEnd?: (end: RunEnd) => void;
}) {
  // Keeps the run on screen while the panel slides out.
  const [shownId, setShownId] = useState(runId);
  if (runId !== null && runId !== shownId) setShownId(runId);

  // Next.js keeps a page alive, hidden, after the user leaves it. The panel
  // sits outside the page, so it must be closed when that happens.
  const [pageHidden, setPageHidden] = useState(false);
  useLayoutEffect(() => {
    // Runs only when the page is shown (again), so it cannot loop.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPageHidden(false);
    return () => setPageHidden(true);
  }, []);

  return (
    <Sheet
      open={runId !== null && !pageHidden}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl">
        <SheetHeader className="border-b pr-12">
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>
            You can close this panel. The run keeps going, and you can find it
            again on the Runs page.
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {shownId ? <RunViewer runId={shownId} onEnd={onEnd} /> : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
