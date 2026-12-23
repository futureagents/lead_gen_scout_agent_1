"use client";

import { useRouter } from "next/navigation";
import { EyeOff } from "lucide-react";
import { useState, useTransition } from "react";

import { undoDoNotContact } from "@/app/(app)/leads/[id]/actions";
import { EmptyState } from "@/components/app/page-parts";
import { Button } from "@/components/ui/button";

/** What a "do not contact" lead's page shows: only its name and Undo. */
export function HiddenLead({ leadId, name }: { leadId: string; name: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [undoing, startUndo] = useTransition();

  function undo() {
    setError(null);
    startUndo(async () => {
      try {
        const result = await undoDoNotContact(leadId);
        if (result) setError(result.error);
        else router.refresh();
      } catch {
        setError("That did not work. Check your connection and try again.");
      }
    });
  }

  return (
    <EmptyState
      icon={EyeOff}
      title={`${name} is hidden`}
      description="You marked this lead “Do not contact”. Scout does not show it or work on it, and will not save its website again."
      action={
        <div className="flex flex-col items-center gap-2">
          <Button variant="outline" disabled={undoing} onClick={undo}>
            {undoing ? "Bringing it back…" : "Undo"}
          </Button>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </div>
      }
    />
  );
}
