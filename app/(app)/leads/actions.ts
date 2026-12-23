"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth";
import { addDoNotContact } from "@/lib/do-not-contact";
import { createClient } from "@/lib/supabase/server";

/** The Leads page shows at most this many. */
const MAX_LEADS = 200;
/** The ids go in the request address, so they are sent in groups. */
const ID_GROUP = 100;
const AT_ONCE = 10;

const idsSchema = z.array(z.uuid()).min(1).max(MAX_LEADS);

export type HideLeadsResult = { hidden: number } | { error: string };

/** Do Not Contact for the leads selected on the Leads page. */
export async function markLeadsDoNotContact(
  leadIds: string[],
): Promise<HideLeadsResult> {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in again." };
  const ids = idsSchema.safeParse(leadIds);
  if (!ids.success) return { error: "Select the leads again and retry." };

  try {
    // The user's own login: Row Level Security finds only their leads.
    const supabase = await createClient();
    let hidden = 0;
    for (let i = 0; i < ids.data.length; i += ID_GROUP) {
      const leads = await supabase
        .from("leads")
        .select("id, domain")
        .in("id", ids.data.slice(i, i + ID_GROUP));
      if (leads.error) throw new Error("Could not read the leads.");
      if (leads.data.length === 0) continue;

      // The list first: if the second step fails the leads are still on
      // screen, and pressing the button again finishes the job.
      for (let j = 0; j < leads.data.length; j += AT_ONCE) {
        await Promise.all(
          leads.data.slice(j, j + AT_ONCE).map((lead) =>
            addDoNotContact(user.id, {
              kind: "domain",
              value: lead.domain,
              reason: "user",
              leadId: lead.id,
            }),
          ),
        );
      }
      const updated = await supabase
        .from("leads")
        .update({ do_not_contact_at: new Date().toISOString() })
        .in(
          "id",
          leads.data.map((lead) => lead.id),
        )
        .select("id");
      if (updated.error) throw new Error("Could not update the leads.");
      hidden += updated.data.length;
    }
    if (hidden === 0) return { error: "We could not find these leads." };

    revalidatePath("/leads", "layout");
    revalidatePath("/dashboard");
    return { hidden };
  } catch (error) {
    console.error(
      "Do not contact for several leads failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return { error: "That did not work. Try again in a moment." };
  }
}
