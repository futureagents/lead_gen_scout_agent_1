// Tool: mobile site speed score for one business website (Assess mission).
import "server-only";

import { z } from "zod";

import { mobileScore } from "@/lib/integrations/pagespeed";
import { createAdminClient } from "@/lib/supabase/admin";
import { markSeen } from "@/lib/tools/seen-hosts";
import type { ScoutTool } from "@/lib/tools/types";

export const definition: ScoutTool["definition"] = {
  name: "check_site_speed",
  description:
    "Get the Google PageSpeed mobile score (0-100) for one business website. " +
    "Use it in the Assess step, only when the user's profile has pagespeed_enabled set to true; otherwise skip it. " +
    "It is slow (10 to 30 seconds), so call it once per business, on the business's own website. " +
    "A low score is a hint that the site is neglected, not proof of anything by itself. " +
    "Use the returned report_url as the evidence_url of a slow-site signal.",
  input_schema: {
    type: "object",
    properties: {
      website: {
        type: "string",
        description:
          "The business's website, e.g. https://example.com or example.com",
      },
    },
    required: ["website"],
    additionalProperties: false,
  },
};

const inputSchema = z.object({
  website: z
    .string()
    .trim()
    .min(1)
    .transform((value) =>
      /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`,
    )
    .pipe(z.url({ protocol: /^https?$/ })),
});

export const handler: ScoutTool["handler"] = async (input, ctx) => {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(
      "check_site_speed needs a `website`, like https://example.com.",
    );
  }
  const { website } = parsed.data;

  // The user's switch in Settings decides, not the model.
  const profile = await createAdminClient()
    .from("profiles")
    .select("pagespeed_enabled")
    .eq("user_id", ctx.userId)
    .maybeSingle();
  if (profile.error) throw new Error("Could not read the settings.");
  if (!profile.data?.pagespeed_enabled) {
    throw new Error(
      "Refused: the site-speed check is off in Settings. Skip this step.",
    );
  }

  const mobile_score = await mobileScore(website);
  // The public report for the same page, so the user can check the number.
  const report_url = `https://pagespeed.web.dev/analysis?${new URLSearchParams({ url: website, form_factor: "mobile" })}`;
  markSeen(ctx.state, [website, report_url]);
  return { website, mobile_score, report_url };
};
