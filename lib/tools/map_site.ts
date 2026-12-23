import "server-only";
import { z } from "zod";
import { mapSite } from "@/lib/integrations/firecrawl";
import type { ScoutTool } from "@/lib/tools/types";

export const definition: ScoutTool["definition"] = {
  name: "map_site",
  description:
    'List the page links of a business website, optionally filtered by a search word. Use it in Enrich first, with search "contact about team", to find the contact, about or team page before reading it. Does not return page text.',
  input_schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      website: { type: "string", description: "The business website URL." },
      search: {
        type: "string",
        description:
          'Words to look for in page links, e.g. "contact about team".',
      },
    },
    required: ["website"],
  },
};

const input = z.object({
  website: z.string().trim().min(1),
  search: z.string().trim().min(1).optional(),
});

export const handler: ScoutTool["handler"] = async (raw) => {
  const parsed = input.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      "map_site needs a `website` URL. `search` is optional text.",
    );
  }
  const links = await mapSite({
    url: parsed.data.website,
    search: parsed.data.search,
  });
  return { links: links.slice(0, 30) };
};

/** The result carries text from outside. The agent loop wraps it as untrusted data. */
export const untrustedResult = true;
