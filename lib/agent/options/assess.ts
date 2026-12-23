// Assess: what code does before the model. save_score sets the lead's status.
import "server-only";

import { readLeadContext } from "@/lib/agent/options/lead-context";
import type { RunAgentOptions } from "@/lib/agent/runAgent";
import { recentVotesSection } from "@/lib/feedback-context";

export function assessOptions(leadId: string): RunAgentOptions {
  return {
    prepare: async ({ userId }) => {
      const [{ section }, votes] = await Promise.all([
        readLeadContext(userId, leadId),
        recentVotesSection(userId),
      ]);
      return { extraSections: [section, votes] };
    },
  };
}
