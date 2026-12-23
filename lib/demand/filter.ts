// Demand Watch's rules, applied by code before the model sees anything.
// Pure functions: no database and no network, so they are easy to check.
import type { GatheredItem } from "@/lib/demand/types";
import {
  estimatePostedAt,
  isForHire,
  isGone,
  readPostUrl,
} from "@/lib/demand/reddit";
import {
  noneFiltered,
  type DemandFiltered,
  type FilterReason,
} from "@/lib/demand/stats";
import { toUsd } from "@/lib/fx";
import type { SearchResult } from "@/lib/integrations/firecrawl";
import type { FreelancerProject } from "@/lib/integrations/freelancer";

export const MAX_BIDS = 30;
export const FREELANCER_MAX_AGE_MS = 72 * 60 * 60 * 1000;
export const REDDIT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const BUDGET_FLOOR_USD = 100;
export const MAX_ITEMS_TO_JUDGE = 15;

/** An item before it gets its ref. */
export type Candidate = Omit<GatheredItem, "ref"> & { forHire: boolean };

/** Postgres refuses the NUL character in text and JSON. */
const clean = (text: string) => text.replaceAll("\u0000", "").trim();

/** Cuts text without leaving half an emoji at the end. */
export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max).replace(/[\uD800-\uDBFF]$/, "")}…`;
}

export const itemKey = (item: { source: string; externalId: string }) =>
  `${item.source}:${item.externalId}`;

/** Null when the project has no link: without a link there is no proof. */
export function fromFreelancer(project: FreelancerProject): Candidate | null {
  if (!project.url) return null;
  const currency = project.currency?.trim().toUpperCase() || null;
  // Freelancer sends 0 when a side of the budget is not set.
  const amount = (value?: number) =>
    typeof value === "number" && value > 0 ? value : null;
  const min = amount(project.budgetMin);
  const max = amount(project.budgetMax);
  return {
    source: "freelancer",
    externalId: String(project.id),
    url: project.url,
    title: clip(clean(project.title), 300) || "Untitled project",
    description: project.description
      ? clip(clean(project.description), 8_000)
      : null,
    projectType:
      project.type === "fixed" || project.type === "hourly"
        ? project.type
        : null,
    budgetMinAmount: min,
    budgetMaxAmount: max,
    budgetCurrency: min === null && max === null ? null : currency,
    budgetMinUsdEquivalent: toUsd(min, currency),
    budgetMaxUsdEquivalent: toUsd(max, currency),
    bidCount: project.bidCount ?? null,
    postedAt: project.timeSubmitted
      ? new Date(project.timeSubmitted * 1000).toISOString()
      : null,
    postedAtEstimated: false,
    forHire: false,
  };
}

/** Null when the result is not a post, or the post is deleted or removed. */
export function fromReddit(
  result: SearchResult,
  now: number,
): Candidate | null {
  const post = readPostUrl(result.url);
  if (!post || isGone(result)) return null;
  const posted = estimatePostedAt(post.id, now);
  return {
    source: "reddit",
    externalId: post.id,
    url: post.url,
    title: clip(clean(result.title), 300) || "Reddit post",
    description: clip(clean(result.description), 8_000) || null,
    projectType: null,
    budgetMinAmount: null,
    budgetMaxAmount: null,
    budgetCurrency: null,
    budgetMinUsdEquivalent: null,
    budgetMaxUsdEquivalent: null,
    bidCount: null,
    postedAt: posted === null ? null : new Date(posted).toISOString(),
    postedAtEstimated: posted !== null,
    forHire: isForHire(result, post.url),
  };
}

/** The first rule an item breaks, or null when it may go to the model. */
function dropReason(
  item: Candidate,
  seen: ReadonlySet<string>,
  budgetFloorUsd: number,
  now: number,
): FilterReason | null {
  if (seen.has(itemKey(item))) return "already_seen";
  if (item.forHire) return "for_hire";
  if (item.bidCount !== null && item.bidCount >= MAX_BIDS) {
    return "too_many_bids";
  }
  const maxAge =
    item.source === "reddit" ? REDDIT_MAX_AGE_MS : FREELANCER_MAX_AGE_MS;
  if (item.postedAt && now - Date.parse(item.postedAt) > maxAge) {
    return "too_old";
  }
  // Only a fixed price with a known dollar amount can be too low. Hourly
  // rates and unknown budgets are kept (CLAUDE.md, Decision 18).
  const usd = item.budgetMaxUsdEquivalent ?? item.budgetMinUsdEquivalent;
  if (item.projectType === "fixed" && usd !== null && usd < budgetFloorUsd) {
    return "low_budget";
  }
  return null;
}

export type FilterOutcome = {
  /** Different items found. The same item from two searches counts once. */
  found: number;
  filtered: DemandFiltered;
  /** What the model judges, freshest first. */
  kept: GatheredItem[];
};

/** Applies every rule. Each item ends in exactly one place: one reason, or kept. */
export function filterItems(args: {
  candidates: Candidate[];
  seen: ReadonlySet<string>;
  minBudgetUsd: number;
  now: number;
}): FilterOutcome {
  const unique = [
    ...new Map(args.candidates.map((c) => [itemKey(c), c])).values(),
  ];
  const floor = Math.max(BUDGET_FLOOR_USD, args.minBudgetUsd || 0);
  const filtered = noneFiltered();
  const left: Candidate[] = [];
  for (const item of unique) {
    const reason = dropReason(item, args.seen, floor, args.now);
    if (reason) filtered[reason] += 1;
    else left.push(item);
  }

  const time = (item: Candidate) =>
    item.postedAt ? Date.parse(item.postedAt) : 0;
  left.sort((a, b) => time(b) - time(a));
  filtered.over_limit = Math.max(0, left.length - MAX_ITEMS_TO_JUDGE);

  const next = { freelancer: 0, reddit: 0 };
  const kept = left.slice(0, MAX_ITEMS_TO_JUDGE).map((item) => {
    next[item.source] += 1;
    const letter = item.source === "freelancer" ? "F" : "R";
    return { ...item, ref: `${letter}${next[item.source]}` };
  });
  return { found: unique.length, filtered, kept };
}
