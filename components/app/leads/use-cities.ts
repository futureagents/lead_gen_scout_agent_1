"use client";

import { useEffect, useState } from "react";

const loaded = new Map<string, string[]>();

/** The cities of one country, biggest first, from public/cities. */
export function useCities(country: string | null): {
  cities: string[];
  state: "idle" | "loading" | "ready" | "failed";
} {
  const [failed, setFailed] = useState<string | null>(null);
  // Changes when a list arrives, so the form shows it.
  const [, setArrived] = useState<string | null>(null);

  useEffect(() => {
    if (!country || loaded.has(country)) return;
    const closed = new AbortController();
    void (async () => {
      try {
        const response = await fetch(
          `/cities/${encodeURIComponent(country)}.json`,
          { signal: closed.signal },
        );
        if (!response.ok) throw new Error("No city list.");
        loaded.set(country, (await response.json()) as string[]);
        setFailed(null);
        setArrived(country);
      } catch {
        if (!closed.signal.aborted) setFailed(country);
      }
    })();
    return () => closed.abort();
  }, [country]);

  if (!country) return { cities: [], state: "idle" };
  const cities = loaded.get(country);
  if (cities) return { cities, state: "ready" };
  return { cities: [], state: failed === country ? "failed" : "loading" };
}
