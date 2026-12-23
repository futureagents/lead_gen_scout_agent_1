// One Freelancer project or Reddit post that Demand Watch's code has found
// and filtered (lib/demand/gather.ts fills these). The model only judges an
// item by its `ref`. Every fact below is copied by code, never by the model.
import type { OpportunitySource } from "@/lib/database.types";

export type GatheredItem = {
  /** Short label the model uses: F1, F2… for Freelancer, R1, R2… for Reddit. */
  ref: string;
  source: OpportunitySource;
  externalId: string;
  url: string;
  title: string;
  description: string | null;
  projectType: "fixed" | "hourly" | null;
  budgetMinAmount: number | null;
  budgetMaxAmount: number | null;
  budgetCurrency: string | null;
  budgetMinUsdEquivalent: number | null;
  budgetMaxUsdEquivalent: number | null;
  bidCount: number | null;
  /** ISO date. For Reddit it is estimated from the post ID. */
  postedAt: string | null;
  postedAtEstimated: boolean;
};
