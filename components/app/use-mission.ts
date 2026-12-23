"use client";

import { useState } from "react";

/**
 * Starts a mission through POST /api/missions/<path> and holds its run id.
 * Pass runId to <RunPanel>. The mission keeps running if the panel is closed.
 */
export function useMission(
  path: "health" | "prospect" | "enrich" | "assess" | "demand-watch",
) {
  const [runId, setRunId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start(body: Record<string, unknown> = {}): Promise<boolean> {
    setStarting(true);
    setError(null);
    try {
      const response = await fetch(`/api/missions/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json()) as {
        runId?: string;
        alreadyRunning?: boolean;
        error?: string;
      };
      if (!response.ok || !data.runId) {
        setError(data.error ?? "The run could not start. Try again.");
        return false;
      }
      setRunId(data.runId);
      // Only Prospect takes a search from the user, so only there could the
      // open run be for something else than what they just asked for.
      if (data.alreadyRunning && path === "prospect") {
        setError(
          "Scout is still working on your last search, so this one did not start. Try again when it ends.",
        );
      }
      return true;
    } catch {
      setError("The run could not start. Check your connection and try again.");
      return false;
    } finally {
      setStarting(false);
    }
  }

  return { runId, starting, error, start, close: () => setRunId(null) };
}
