// The user's latest thumbs up and thumbs down, written as a section for a
// mission's first message. It saves the model a get_feedback call.
import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { untrusted } from "@/lib/tools/untrusted";

const TITLE = "The user's recent votes";
const MAX_VOTES = 20;

const cut = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max)}…` : text;

/** Never throws: when the votes cannot be read, the section says so. */
export async function recentVotesSection(
  userId: string,
): Promise<{ title: string; body: string }> {
  try {
    return { title: TITLE, body: await votesText(userId) };
  } catch (error) {
    console.error(
      "Recent votes:",
      error instanceof Error ? error.message : "unknown error",
    );
    return {
      title: TITLE,
      body: "The votes could not be read. Judge without them.",
    };
  }
}

async function votesText(userId: string): Promise<string> {
  const db = createAdminClient();
  const votes = await db
    .from("feedback")
    .select("lead_id, opportunity_id, vote, note")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(MAX_VOTES);
  if (votes.error) throw new Error("Could not read the votes.");
  if (votes.data.length === 0) return "No votes yet.";

  const leadIds = votes.data.flatMap((v) => (v.lead_id ? [v.lead_id] : []));
  const postIds = votes.data.flatMap((v) =>
    v.opportunity_id ? [v.opportunity_id] : [],
  );
  const [leads, posts] = await Promise.all([
    leadIds.length
      ? db
          .from("leads")
          .select("id, name, niche, city, country")
          .eq("user_id", userId)
          .in("id", leadIds)
      : { data: [], error: null },
    postIds.length
      ? db
          .from("opportunities")
          .select("id, title, source, why_it_fits")
          .eq("user_id", userId)
          .in("id", postIds)
      : { data: [], error: null },
  ]);
  if (leads.error || posts.error) {
    throw new Error("Could not read the voted items.");
  }
  const leadById = new Map(leads.data.map((l) => [l.id, l]));
  const postById = new Map(posts.data.map((p) => [p.id, p]));

  const lines = votes.data.flatMap((v) => {
    const thumb = v.vote === 1 ? "👍" : "👎";
    const note = v.note ? ` Note: ${cut(v.note, 200)}` : "";
    const lead = v.lead_id ? leadById.get(v.lead_id) : undefined;
    if (lead) {
      const where = [lead.niche, lead.city, lead.country]
        .filter(Boolean)
        .join(", ");
      return [`${thumb} Business: ${cut(lead.name, 120)} (${where}).${note}`];
    }
    const post = v.opportunity_id ? postById.get(v.opportunity_id) : undefined;
    if (post) {
      const why = post.why_it_fits ? ` ${cut(post.why_it_fits, 160)}` : "";
      return [
        `${thumb} Post on ${post.source}: ${cut(post.title, 160)}.${why}${note}`,
      ];
    }
    return [];
  });
  if (lines.length === 0) return "No votes yet.";
  // Names and titles were found on the web.
  return `Newest first. 👍 = more like this, 👎 = less like this.\n${untrusted(lines.join("\n"))}`;
}
