// Proof links must come from a site this run really looked at. Without this, a
// made-up link, or one planted in a web page, could back a signal or a score.
import type { RunState } from "@/lib/tools/types";

export function hostOf(link: string): string | null {
  try {
    return new URL(
      /^https?:\/\//i.test(link) ? link : `https://${link}`,
    ).hostname
      .toLowerCase()
      .replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function markSeen(state: RunState, links: string[]): void {
  for (const link of links) {
    const host = hostOf(link);
    if (host) state.seenHosts.add(host);
  }
}

export function isSeen(state: RunState, link: string): boolean {
  const host = hostOf(link);
  return host !== null && state.seenHosts.has(host);
}
