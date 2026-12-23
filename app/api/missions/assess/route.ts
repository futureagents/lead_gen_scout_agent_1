// The "Score this lead" button on a lead's page. Answers at once with the run id;
// the Assess agent keeps working in the background.
import { handleMissionPost } from "@/lib/agent/launch";
import { assessOptions } from "@/lib/agent/options/assess";
import { readLeadRequest } from "@/lib/agent/options/lead-context";

export const maxDuration = 300;

export async function POST(request: Request) {
  return handleMissionPost(request, async (body, userId) => {
    const lead = await readLeadRequest(body, userId);
    if ("error" in lead) return lead;
    return {
      mission: "assess",
      input: { lead_id: lead.leadId },
      leadId: lead.leadId,
      options: assessOptions(lead.leadId),
    };
  });
}
