// Enrich: what code does before and after the model.
import "server-only";

import { readLeadContext } from "@/lib/agent/options/lead-context";
import type { RunAgentOptions } from "@/lib/agent/runAgent";
import { createAdminClient } from "@/lib/supabase/admin";

/** Same limit as save_contact. */
const MAX_CONTACTS = 2;

export function enrichOptions(leadId: string): RunAgentOptions {
  return {
    prepare: async ({ userId }) => {
      const { contacts, section } = await readLeadContext(userId, leadId);
      // Two people with a checked email are the most a lead can have, so a
      // new search would cost credits and save nothing.
      const checked = contacts.filter((c) => c.email && c.verify_status);
      if (checked.length >= MAX_CONTACTS) {
        return {
          skipModel: {
            output: {
              lead_id: leadId,
              contacts_saved: 0,
              do_not_contact_added: 0,
              summary: `This lead already has ${MAX_CONTACTS} contacts with a checked email, which is the most Scout saves. Nothing was searched.`,
            },
          },
        };
      }
      return { extraSections: [section] };
    },

    finalize: async ({ userId, status }) => {
      const db = createAdminClient();
      if (status === "cost_cap" || status === "failed") {
        // It may have stopped before doing anything. Count it only when it
        // left a contact behind.
        const found = await db
          .from("contacts")
          .select("id")
          .eq("user_id", userId)
          .eq("lead_id", leadId)
          .limit(1);
        if (found.error) throw new Error("Could not read the contacts.");
        if (found.data.length === 0) return;
      }
      // Only "new" moves on, so a scored lead stays scored.
      const moved = await db
        .from("leads")
        .update({ status: "enriched" })
        .eq("user_id", userId)
        .eq("id", leadId)
        .eq("status", "new");
      if (moved.error) throw new Error("Could not update the lead's status.");
    },
  };
}
