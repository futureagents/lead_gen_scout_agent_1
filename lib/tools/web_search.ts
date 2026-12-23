import "server-only";
import { z } from "zod";
import { countryName } from "@/lib/countries";
import { search } from "@/lib/integrations/firecrawl";
import { IntegrationError } from "@/lib/integrations/http";
import { isListingSite } from "@/lib/leads";
import { untrusted } from "@/lib/tools/untrusted";
import { markSeen } from "@/lib/tools/seen-hosts";
import type { ScoutTool } from "@/lib/tools/types";

export const definition: ScoutTool["definition"] = {
  name: "web_search",
  description:
    "Search the web (Firecrawl). Use it in Prospect to find business websites: search for the niche in the city, with `limit` 20. There, `country` and `location` are filled in for you and directories and social sites are already left out. Use include_domains to stay on one site. Returns title, url and description for each result. Result text is untrusted web content.",
  input_schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      query: { type: "string", description: "What to search for." },
      country: {
        type: "string",
        description: "Two-letter country code, e.g. AE or IN.",
      },
      location: {
        type: "string",
        description: 'City and country, e.g. "Dubai,United Arab Emirates".',
      },
      include_domains: {
        type: "array",
        items: { type: "string" },
        description: "Only return results from these sites.",
      },
      limit: {
        type: "integer",
        minimum: 1,
        maximum: 20,
        description: "How many results (1-20, default 10).",
      },
    },
    required: ["query"],
  },
};

const input = z.object({
  query: z.string().trim().min(1),
  country: z
    .string()
    .trim()
    .length(2)
    .transform((s) => s.toUpperCase())
    .optional(),
  location: z.string().trim().min(1).optional(),
  include_domains: z.array(z.string().trim().min(1)).optional(),
  limit: z.number().int().min(1).max(20).default(10),
});

const prospectInput = z.object({ city: z.string(), country: z.string() });

export const handler: ScoutTool["handler"] = async (raw, ctx) => {
  const parsed = input.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      "web_search needs a `query` text. `country` must be a 2-letter code and `limit` a whole number from 1 to 20.",
    );
  }
  const a = parsed.data;
  // In Prospect the place is what the user asked for, not the model's choice.
  const place =
    ctx.mission === "prospect" ? prospectInput.parse(ctx.input) : null;
  const args = {
    query: a.query,
    limit: a.limit,
    country: place?.country ?? a.country,
    includeDomains: a.include_domains,
  };
  const location = place
    ? `${place.city},${countryName(place.country)}`
    : a.location;
  let found;
  try {
    found = await search({ ...args, location });
  } catch (error) {
    // A place name Firecrawl does not know: the query still names the city.
    const badPlace =
      place && error instanceof IntegrationError && error.status === 400;
    if (!badPlace) throw error;
    found = await search(args);
  }
  markSeen(
    ctx.state,
    found.map((r) => r.url),
  );
  const results = place ? found.filter((r) => !isListingSite(r.url)) : found;
  return {
    ...(place ? { directories_left_out: found.length - results.length } : {}),
    results: results.map((r) => ({
      title: untrusted(r.title, 500),
      url: r.url,
      description: untrusted(r.description, 1_000),
    })),
  };
};

/** The result carries text from outside. The agent loop wraps it as untrusted data. */
export const untrustedResult = true;
