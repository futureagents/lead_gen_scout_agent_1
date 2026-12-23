"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth";
import {
  addDoNotContact,
  removeDoNotContactDomain,
} from "@/lib/do-not-contact";
import { createClient } from "@/lib/supabase/server";

export type ActionResult = { error: string };

const LOGIN: ActionResult = { error: "Please log in again." };
const FAILED: ActionResult = {
  error: "That did not work. Try again in a moment.",
};

/** Reads the lead with the user's own login, so only their lead is found. */
async function findLead(leadId: string) {
  const id = z.uuid().safeParse(leadId);
  if (!id.success) return null;
  const { data, error } = await (
    await createClient()
  )
    .from("leads")
    .select("id, domain")
    .eq("id", id.data)
    .maybeSingle();
  if (error) throw new Error("Could not read the lead.");
  return data;
}

async function setHidden(leadId: string, at: string | null) {
  const { data, error } = await (
    await createClient()
  )
    .from("leads")
    .update({ do_not_contact_at: at })
    .eq("id", leadId)
    .select("id");
  if (error || data.length === 0) throw new Error("Could not update the lead.");
}

function refreshLists(leadId: string) {
  revalidatePath("/leads");
  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/dashboard");
}

function log(what: string, error: unknown) {
  console.error(
    `${what} failed:`,
    error instanceof Error ? error.message : "unknown error",
  );
}

/** Hides the lead everywhere and keeps its website from being saved again. */
export async function markDoNotContact(leadId: string): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return LOGIN;
  try {
    const lead = await findLead(leadId);
    if (!lead) return { error: "We could not find this lead." };
    // The list first: if the second step fails the lead is still on screen,
    // and pressing the button again finishes the job.
    await addDoNotContact(user.id, {
      kind: "domain",
      value: lead.domain,
      reason: "user",
      leadId: lead.id,
    });
    await setHidden(lead.id, new Date().toISOString());
    refreshLists(lead.id);
  } catch (error) {
    log("Do not contact", error);
    return FAILED;
  }
  redirect("/leads");
}

/** Shows the lead again and takes its website off Do Not Contact. */
export async function undoDoNotContact(
  leadId: string,
): Promise<ActionResult | null> {
  const user = await getCurrentUser();
  if (!user) return LOGIN;
  try {
    const lead = await findLead(leadId);
    if (!lead) return { error: "We could not find this lead." };
    await removeDoNotContactDomain(user.id, lead.domain);
    await setHidden(lead.id, null);
    refreshLists(lead.id);
    return null;
  } catch (error) {
    log("Undo do not contact", error);
    return FAILED;
  }
}
