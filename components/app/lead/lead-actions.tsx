"use client";

import { Ban, Gauge, UserSearch } from "lucide-react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { markDoNotContact } from "@/app/(app)/leads/[id]/actions";
import { RunPanel } from "@/components/app/run-panel";
import { useMission } from "@/components/app/use-mission";
import { Button } from "@/components/ui/button";

const REFRESH_EVERY_MS = 5_000;

export function LeadActions({
  leadId,
  working,
}: {
  leadId: string;
  /** True while a run for this lead is still going. */
  working: boolean;
}) {
  const router = useRouter();
  const enrich = useMission("enrich");
  const assess = useMission("assess");
  const [confirming, setConfirming] = useState(false);
  const [hideError, setHideError] = useState<string | null>(null);
  const [hiding, startHiding] = useTransition();

  // A run keeps going when its panel is closed. Look again until it is done,
  // so the page still fills in by itself.
  const panelOpen = enrich.runId !== null || assess.runId !== null;
  useEffect(() => {
    if (!working || panelOpen) return;
    const timer = setInterval(() => router.refresh(), REFRESH_EVERY_MS);
    return () => clearInterval(timer);
  }, [working, panelOpen, router]);

  const busy = enrich.starting || assess.starting || hiding;
  const error = enrich.error ?? assess.error ?? hideError;

  function hide() {
    setHideError(null);
    startHiding(async () => {
      try {
        // On success the action opens the Leads page.
        const result = await markDoNotContact(leadId);
        if (result?.error) setHideError(result.error);
      } catch (error) {
        // Going to the Leads page on success also arrives here.
        unstable_rethrow(error);
        setHideError("That did not work. Check your connection and try again.");
      }
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => enrich.start({ leadId })}>
          <UserSearch aria-hidden="true" />
          {enrich.starting ? "Starting…" : "Find contacts"}
        </Button>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => assess.start({ leadId })}
        >
          <Gauge aria-hidden="true" />
          {assess.starting ? "Starting…" : "Score this lead"}
        </Button>
        <Button
          variant="destructive"
          disabled={busy}
          aria-expanded={confirming}
          onClick={() => setConfirming((open) => !open)}
        >
          <Ban aria-hidden="true" />
          Do not contact
        </Button>
      </div>

      {confirming ? (
        <div
          role="group"
          aria-label="Confirm do not contact"
          className="flex flex-col gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm"
        >
          <p>
            Hide this lead everywhere? Scout will not show it, work on it or
            save this website again. You can undo it later only from this page,
            so keep its link if you are not sure.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="destructive" disabled={hiding} onClick={hide}>
              {hiding ? "Hiding…" : "Yes, hide it"}
            </Button>
            <Button
              variant="outline"
              disabled={hiding}
              onClick={() => setConfirming(false)}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <RunPanel
        runId={enrich.runId}
        title="Find contacts"
        onClose={() => {
          enrich.close();
          router.refresh();
        }}
        onEnd={() => router.refresh()}
      />
      <RunPanel
        runId={assess.runId}
        title="Score this lead"
        onClose={() => {
          assess.close();
          router.refresh();
        }}
        onEnd={() => router.refresh()}
      />
    </div>
  );
}
