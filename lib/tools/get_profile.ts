// Agent tool: reads the user's own settings. Never returns contact details.
import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import type { ScoutTool } from "@/lib/tools/types";

export const definition: ScoutTool["definition"] = {
  name: "get_profile",
  description:
    "Read what the user sells and who they want as clients: services, target niches, target countries, minimum budget and whether the site-speed check is on. The profile is already in your first message, so call this only if that part is missing.",
  input_schema: {
    type: "object",
    properties: {},
    additionalProperties: false,
  },
};

export const handler: ScoutTool["handler"] = async (_input, ctx) => {
  const { data, error } = await createAdminClient()
    .from("profiles")
    .select(
      "services, target_niches, target_countries, demand_keywords, min_budget_usd, pagespeed_enabled",
    )
    .eq("user_id", ctx.userId)
    .maybeSingle();
  if (error) throw new Error("Could not read the profile.");
  if (!data) throw new Error("This user has no profile yet.");
  return { ...data, min_budget_usd: Number(data.min_budget_usd) };
};
