import type {
  OpportunitySource,
  OpportunityStatus,
} from "@/lib/database.types";

/** One card. All texts are made on the server, so the browser only shows them. */
export type OpportunityCardData = {
  id: string;
  title: string;
  source: OpportunitySource;
  status: OpportunityStatus;
  /** Null when the link is not http or https. */
  url: string | null;
  posted: string;
  budget: string;
  budgetUsd: string | null;
  bids: string;
  score: number;
  parts: { label: string; points: number; max: number }[];
  why: string | null;
  opening: string | null;
  redFlags: string[];
  vote: 1 | -1 | null;
  /** Set when an alert was recorded for it. */
  alert: { when: string; reason: string | null } | null;
};

export type TabKey = "new" | "saved" | "dismissed" | "alerts";

export type OpportunityList = {
  items: OpportunityCardData[];
  /** All items in this tab, also the ones past the page limit. */
  total: number;
};

export const SOURCE_NAMES: Record<OpportunitySource, string> = {
  freelancer: "Freelancer.com",
  reddit: "Reddit",
};
