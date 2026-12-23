import "server-only";

import { z } from "zod";

import { isConfigured, searchMaps } from "@/lib/integrations/serpapi";
import type { ScoutTool } from "@/lib/tools/types";

const MAX_RESULTS = 40;

const input = z.object({
  niche: z.string().trim().min(1).max(100),
  city: z.string().trim().min(1).max(100),
});

/** Outside text: plain, single line, cut short. */
function plain(text: string | undefined, max: number): string | null {
  if (!text) return null;
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return null;
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

export const definition: ScoutTool["definition"] = {
  name: "search_maps",
  description:
    "Find real local businesses on Google Maps for one niche in one city, e.g. niche 'dental clinics', city 'Dubai'. This is the FIRST source for the Prospect mission: call it once per run, before any web search. Returns only businesses that have their own website, with phone, rating, review count, address and category. Businesses without a website are left out and counted.",
  input_schema: {
    type: "object",
    properties: {
      niche: {
        type: "string",
        description: "The kind of business, e.g. 'dental clinics'.",
      },
      city: {
        type: "string",
        description: "The target city, e.g. 'Dubai'.",
      },
    },
    required: ["niche", "city"],
    additionalProperties: false,
  },
};

export const handler: ScoutTool["handler"] = async (raw) => {
  const { niche, city } = input.parse(raw);
  const query = `${niche} in ${city}`;
  const results = await searchMaps(query);

  const businesses = results
    .filter((r) => r.website)
    .slice(0, MAX_RESULTS)
    .map((r) => ({
      name: plain(r.title, 120),
      website: plain(r.website, 300),
      phone: plain(r.phone, 40),
      rating: r.rating ?? null,
      reviews: r.reviews ?? null,
      address: plain(r.address, 200),
      category: plain(r.type, 80),
    }));

  return {
    query,
    businesses,
    dropped_without_website: results.filter((r) => !r.website).length,
  };
};

export const isAvailable: NonNullable<ScoutTool["isAvailable"]> = () =>
  isConfigured();

/** The result carries text from outside. The agent loop wraps it as untrusted data. */
export const untrustedResult = true;
