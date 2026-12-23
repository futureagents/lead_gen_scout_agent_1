// The "Find contacts" button on a lead's page. Answers at once with the run id;
// the Enrich agent keeps working in the background.
import { handleMissionPost } from "@/lib/agent/launch";
import { enrichOptions } from "@/lib/agent/options/enrich";
import { readLeadRequest } from "@/lib/agent/options/lead-context";

export const maxDuration = 300;

export async function POST(request: Request) {
  return handleMissionPost(request, async (body, userId) => {
    const lead = await readLeadRequest(body, userId);
    if ("error" in lead) return lead;
    return {
      mission: "enrich",
      input: { lead_id: lead.leadId },
      leadId: lead.leadId,
      options: enrichOptions(lead.leadId),
    };
  });
}
