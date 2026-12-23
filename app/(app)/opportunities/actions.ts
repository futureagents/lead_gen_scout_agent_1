"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type ActionResult = { ok: true } | { ok: false; message: string };

const LOGIN: ActionResult = { ok: false, message: "Please log in again." };
const FAILED: ActionResult = {
  ok: false,
  message: "That did not save. Try again in a moment.",
};

const statusInput = z.object({
  id: z.uuid(),
  status: z.enum(["new", "saved", "dismissed"]),
});

const voteInput = z.object({
  id: z.uuid(),
  /** null takes the vote back. */
  vote: z.union([z.literal(1), z.literal(-1), z.null()]),
});

/** Moves one opportunity to New, Saved or Dismissed. */
export async function setOpportunityStatus(
  input: z.input<typeof statusInput>,
): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return LOGIN;
  const parsed = statusInput.safeParse(input);
  if (!parsed.success) return FAILED;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("opportunities")
    .update({ status: parsed.data.status })
    .eq("user_id", user.id)
    .eq("id", parsed.data.id)
    .select("id");
  if (error || data.length === 0) return FAILED;
  refresh();
  return { ok: true };
}

/** Saves a thumbs up or down, or takes it back. The next run reads the votes. */
export async function voteOpportunity(
  input: z.input<typeof voteInput>,
): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return LOGIN;
  const parsed = voteInput.safeParse(input);
  if (!parsed.success) return FAILED;
  const { id, vote } = parsed.data;

  const supabase = await createClient();
  const { error } =
    vote === null
      ? await supabase
          .from("feedback")
          .delete()
          .eq("user_id", user.id)
          .eq("opportunity_id", id)
      : // One vote per item: a second vote replaces the first.
        await supabase
          .from("feedback")
          .upsert(
            { user_id: user.id, opportunity_id: id, vote, source: "app" },
            { onConflict: "user_id,opportunity_id" },
          );
  if (error) return FAILED;
  refresh();
  return { ok: true };
}
