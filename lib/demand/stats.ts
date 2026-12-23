// The counts of one Demand Watch run, saved in runs.stats.
// Every found item has exactly one outcome: found = all of `filtered` + saved.
// Safe on server and client.
import { z } from "zod";

const count = z.number().int().min(0);

export const filteredSchema = z.object({
  too_many_bids: count,
  too_old: count,
  already_seen: count,
  for_hire: count,
  low_budget: count,
  /** Cut because only the freshest items go to the model. They can come back. */
  over_limit: count,
  not_a_buyer: count,
  off_topic: count,
  /** Sent to the model, but the run stopped before it gave a verdict. */
  not_judged: count,
});

export const demandStatsSchema = z.object({
  found: count,
  filtered: filteredSchema,
  saved: count,
  would_alert: count,
  /** Searches that did not work, out of `searches`. */
  searches: count,
  searches_failed: count,
});

export type DemandFiltered = z.infer<typeof filteredSchema>;
export type DemandStats = z.infer<typeof demandStatsSchema>;
export type FilterReason = keyof DemandFiltered;

/** Screen text. The first five are always shown, the rest only when above zero. */
export const FILTER_LABELS: Record<FilterReason, string> = {
  too_many_bids: "Too many bids",
  too_old: "Too old",
  not_a_buyer: "Not a buyer",
  already_seen: "Already seen",
  off_topic: "Off-topic",
  for_hire: "Offering their own work",
  low_budget: "Budget too low",
  over_limit: "Over the 15 per run limit",
  not_judged: "Not judged",
};
export const MAIN_REASONS: readonly FilterReason[] = [
  "too_many_bids",
  "too_old",
  "not_a_buyer",
  "already_seen",
  "off_topic",
];

export const noneFiltered = (): DemandFiltered => ({
  too_many_bids: 0,
  too_old: 0,
  already_seen: 0,
  for_hire: 0,
  low_budget: 0,
  over_limit: 0,
  not_a_buyer: 0,
  off_topic: 0,
  not_judged: 0,
});

export const totalFiltered = (filtered: DemandFiltered): number =>
  Object.values(filtered).reduce((sum, n) => sum + n, 0);

/** The saved stats, or null when a run has none (or an older shape). */
export function readDemandStats(value: unknown): DemandStats | null {
  const parsed = demandStatsSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
