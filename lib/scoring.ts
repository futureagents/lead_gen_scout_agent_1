// Score rules fixed in code. The model never picks a band.
//   Hot 70+, Warm 40-69, Cold under 40.
//   A lead is Hot only when Need is 12 out of 25 or more.
import type { ScoreBand } from "@/lib/database.types";

export const HOT_FROM = 70;
export const WARM_FROM = 40;
/** The least Need points (out of 25) a Hot lead must have. */
export const HOT_NEED_FROM = 12;

export function bandFor(total: number, need: number): ScoreBand {
  if (total >= HOT_FROM && need >= HOT_NEED_FROM) return "hot";
  if (total >= WARM_FROM) return "warm";
  return "cold";
}

export type ScorePart = {
  /** Shown in messages, e.g. "Can pay". */
  label: string;
  points: number;
  reason: string;
  evidenceUrl: string | null;
};

/** True when the reason says the part could not be checked. */
export function isSkipped(reason: string): boolean {
  return /^skipped:/i.test(reason.trim());
}

/** The link when it is a full http or https address, otherwise null. */
export function httpLink(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:"
      ? url.href
      : null;
  } catch {
    return null;
  }
}

/**
 * Checks that every part of a score is backed by a proof link. A part may
 * have no link only when it was skipped, and a skipped part scores 0.
 * Returns what is wrong, or an empty list.
 */
export function scoreProblems(parts: ScorePart[]): string[] {
  const problems: string[] = [];
  for (const { label, points, reason, evidenceUrl } of parts) {
    if (isSkipped(reason) && points !== 0) {
      problems.push(`${label} was skipped, so it must be 0 points.`);
    } else if (!isSkipped(reason) && !httpLink(evidenceUrl)) {
      problems.push(
        `${label} has no proof link (a full http or https URL). Add one, or give it 0 and start its reason with "Skipped:".`,
      );
    }
  }
  if (problems.length === 0 && !parts.some((p) => httpLink(p.evidenceUrl))) {
    problems.push("Nothing could be checked, so there is no score to save.");
  }
  return problems;
}

/** Signals older than this are not saved or shown. */
export const SIGNAL_MAX_AGE_DAYS = 90;

/**
 * The signals that belong to the lead's current score.
 *
 * Every Assess run adds its own signals and never deletes older ones, so a
 * run that fails loses nothing. The page shows only the signals of the run
 * that made the current score. With no score yet, it shows the newest run's.
 */
export function currentSignals<
  T extends { run_id: string | null; seen_at: string; created_at: string },
>(signals: T[], score: { run_id: string | null } | null, now: number): T[] {
  const oldest = now - SIGNAL_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
  let runId = score?.run_id;
  if (!runId) {
    if (signals.length === 0) return [];
    runId = signals.reduce((a, b) =>
      Date.parse(b.created_at) > Date.parse(a.created_at) ? b : a,
    ).run_id;
  }
  return signals.filter(
    (s) => s.run_id === runId && Date.parse(s.seen_at) >= oldest,
  );
}
