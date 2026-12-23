import { handleMissionPost } from "@/lib/agent/launch";
import { demandSetupProblem, demandWatchOptions } from "@/lib/demand/options";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 300;

/** Starts Demand Watch in the background and answers with the run id. */
export async function POST(request: Request) {
  return handleMissionPost(request, async (_body, userId) => {
    const profile = await createAdminClient()
      .from("profiles")
      .select("services, demand_keywords")
      .eq("user_id", userId)
      .maybeSingle();
    if (profile.error) throw new Error("Could not read the profile.");
    if (!profile.data) {
      return { error: "Fill in your Settings first, then run Demand Watch." };
    }
    const problem = demandSetupProblem(profile.data);
    if (problem) return { error: problem };
    return {
      mission: "demand_watch",
      input: {},
      options: demandWatchOptions(),
    };
  });
}
