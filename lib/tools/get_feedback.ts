// Agent tool: the user's last 20 thumbs up and thumbs down, with what each was about.
import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import type { ScoutTool } from "@/lib/tools/types";

export const definition: ScoutTool["definition"] = {
  name: "get_feedback",
  description:
    "Read the user's last 20 thumbs-up and thumbs-down votes with the business or post each was about. Use it to score items like their thumbs-up higher and items like their thumbs-down lower. Call it only when the votes are not already in your first message.",
  input_schema: {
    type: "object",
    properties: {},
    additionalProperties: false,
  },
};

export const handler: ScoutTool["handler"] = async (_input, ctx) => {
  const db = createAdminClient();
  const votes = await db
    .from("feedback")
    .select("lead_id, opportunity_id, vote, note, updated_at")
    .eq("user_id", ctx.userId)
    .order("updated_at", { ascending: false })
    .limit(20);
  if (votes.error) throw new Error("Could not read the votes.");

  const leadIds = votes.data.flatMap((v) => (v.lead_id ? [v.lead_id] : []));
  const oppIds = votes.data.flatMap((v) =>
    v.opportunity_id ? [v.opportunity_id] : [],
  );
  const leads = leadIds.length
    ? await db
        .from("leads")
        .select("id, name, niche, city, country")
        .eq("user_id", ctx.userId)
        .in("id", leadIds)
    : { data: [], error: null };
  const opps = oppIds.length
    ? await db
        .from("opportunities")
        .select("id, title, source, verdict")
        .eq("user_id", ctx.userId)
        .in("id", oppIds)
    : { data: [], error: null };
  if (leads.error || opps.error)
    throw new Error("Could not read the voted items.");

  const leadById = new Map((leads.data ?? []).map((l) => [l.id, l]));
  const oppById = new Map((opps.data ?? []).map((o) => [o.id, o]));

  return {
    votes: votes.data.map((v) => {
      const lead = v.lead_id ? leadById.get(v.lead_id) : undefined;
      const opp = v.opportunity_id ? oppById.get(v.opportunity_id) : undefined;
      return {
        vote: v.vote === 1 ? "up" : "down",
        note: v.note,
        business: lead
          ? {
              name: lead.name,
              niche: lead.niche,
              city: lead.city,
              country: lead.country,
            }
          : undefined,
        post: opp
          ? { title: opp.title, source: opp.source, verdict: opp.verdict }
          : undefined,
      };
    }),
  };
};

/** Names and titles were found on the web. The agent loop wraps them as untrusted data. */
export const untrustedResult = true;
