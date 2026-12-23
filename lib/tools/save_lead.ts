// Agent tool: saves one business through saveLead(), the only way a business
// is saved. Duplicates are merged; directories and Do Not Contact are refused.
//
// Checked here in code, not left to the prompt:
// - at most `limit` new businesses per Prospect run, also when several calls
//   run at the same time
// - the niche, city and country are the ones the user asked for
// - the model must confirm the business is in that city
import "server-only";

import { z } from "zod";

import { saveLead, type SaveLeadResult } from "@/lib/leads";
import type { RunState, ScoutTool } from "@/lib/tools/types";

const text = (description: string) => ({
  type: "string" as const,
  description,
});

export const definition: ScoutTool["definition"] = {
  name: "save_lead",
  description:
    "Save one real, independent business. Call it once per business, with several calls in the same reply. The niche, city and country are filled in from the mission input. A business already saved is merged, not saved twice. Directories, businesses on Do Not Contact and anything past the limit are refused. Read the reply: it says if the business was saved, merged or refused. Only pass details you saw. Never invent a name, phone, email or link.",
  input_schema: {
    type: "object",
    properties: {
      name: text("The business name."),
      website: text(
        "The home page of the business's own website, not a directory page.",
      ),
      in_target_city: {
        type: "boolean",
        description:
          "True only if a page or search result shows the business is in the city from the mission input. False if it is elsewhere or you are not sure.",
      },
      source: {
        type: "string",
        enum: ["firecrawl_search", "list_page"],
        description:
          "firecrawl_search when its own site was a search result, list_page when you found it on a list article.",
      },
      source_url: text("The page where you found it."),
      phones: {
        type: "array",
        items: { type: "string" },
        description: "Phone numbers you saw on the business's own site.",
      },
      emails: {
        type: "array",
        items: { type: "string" },
        description: "Emails you saw on the business's own site.",
      },
      linkedin_url: text("The business's LinkedIn company page."),
      instagram_url: text("The business's Instagram profile."),
      founder_name: text(
        "A real person's name shown as founder, owner or director. Leave out if not shown.",
      ),
      founder_linkedin_url: text(
        "The founder's LinkedIn URL, only if a search result shows them in the target city.",
      ),
      notes: text("One short note, if useful."),
    },
    required: ["name", "website", "in_target_city", "source", "source_url"],
    additionalProperties: false,
  },
};

const prospectInput = z.object({
  niche: z.string(),
  city: z.string(),
  country: z.string(),
  limit: z.number().int().min(1),
});

const queues = new WeakMap<RunState, Promise<unknown>>();

/**
 * Runs one save at a time for each run and stops at `limit` new businesses.
 * Saves asked for in the same reply start together, so without the queue two
 * of them could both take the last place, or both miss that they are the same.
 */
export function saveWithinLimit(
  state: RunState,
  limit: number,
  save: () => Promise<SaveLeadResult>,
): Promise<SaveLeadResult> {
  const turn = async (): Promise<SaveLeadResult> => {
    if (state.newLeadIds.size >= limit) {
      return {
        saved: false,
        reason: `the limit of ${limit} new businesses is reached. Save no more and give your final reply.`,
      };
    }
    const result = await save();
    if (result.saved && !result.merged) state.newLeadIds.add(result.lead_id);
    return result;
  };
  const next = (queues.get(state) ?? Promise.resolve()).then(turn);
  queues.set(
    state,
    next.catch(() => undefined),
  );
  return next;
}

export const handler: ScoutTool["handler"] = async (raw, ctx) => {
  const { in_target_city: inTargetCity, ...details } = z
    .record(z.string(), z.unknown())
    .parse(raw);

  let result: SaveLeadResult;
  if (ctx.mission === "prospect") {
    const { niche, city, country, limit } = prospectInput.parse(ctx.input);
    if (inTargetCity !== true) {
      throw new Error(
        `Refused: only businesses you have seen to be in ${city} are saved.`,
      );
    }
    result = await saveWithinLimit(ctx.state, limit, () =>
      saveLead(ctx.userId, { ...details, niche, city, country }),
    );
  } else {
    result = await saveLead(ctx.userId, details);
  }
  // A refusal is an error for the model: it must not count the business as saved.
  if (!result.saved) throw new Error(`Refused: ${result.reason}`);
  return result;
};
