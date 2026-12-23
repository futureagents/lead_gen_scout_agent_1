// SerpAPI client: Google Maps search and a free account-info health check.
// Endpoints and fields come from docs/api-tests.md (SerpAPI section).
import "server-only";

import { z } from "zod";

import { optionalEnv, requireEnv } from "@/lib/env.server";
import { off, timed, type HealthResult } from "@/lib/health-types";
import { badShape, fetchJson, IntegrationError } from "@/lib/integrations/http";

const SERVICE = "SerpAPI";
const SEARCH_URL = "https://serpapi.com/search.json";
const ACCOUNT_URL = "https://serpapi.com/account.json";
const MAX_ERROR_LENGTH = 200;

export type MapsBusiness = {
  title: string;
  type?: string;
  phone?: string;
  website?: string;
  rating?: number;
  reviews?: number;
  address?: string;
  placeId?: string;
};

export function isConfigured(): boolean {
  return Boolean(optionalEnv("SERPAPI_API_KEY"));
}

/** SerpAPI can answer HTTP 200 with { "error": "..." }. That is a failure. */
function throwIfErrorField(body: unknown, key: string): void {
  if (!body || typeof body !== "object") return;
  const error = (body as Record<string, unknown>).error;
  if (typeof error !== "string") return;
  let message = error
    .split(key)
    .join("[hidden]")
    .replace(/https?:\/\/\S+/g, "[link]");
  if (message.length > MAX_ERROR_LENGTH) {
    message = `${message.slice(0, MAX_ERROR_LENGTH)}…`;
  }
  throw new IntegrationError(
    SERVICE,
    message || `${SERVICE} returned an error.`,
  );
}

async function get(
  baseUrl: string,
  params: Record<string, string>,
  key: string,
): Promise<unknown> {
  // The key goes in the query string (the tested form). The URL is never
  // put in an error or a log.
  const query = new URLSearchParams({ ...params, api_key: key });
  const body = await fetchJson(SERVICE, `${baseUrl}?${query.toString()}`, {
    secrets: [key],
  });
  throwIfErrorField(body, key);
  return body;
}

// Every field except title is optional (docs/api-tests.md). Numbers and text
// that do not match the expected type are dropped, not fatal.
const optionalText = z.string().optional().catch(undefined);
const optionalNumber = z.number().optional().catch(undefined);

const mapsSchema = z.object({
  local_results: z
    .array(
      z.object({
        title: z.string(),
        type: optionalText,
        phone: optionalText,
        website: optionalText,
        rating: optionalNumber,
        reviews: optionalNumber,
        address: optionalText,
        place_id: optionalText,
      }),
    )
    .optional(),
});

/**
 * Google Maps: businesses for a niche in a city, e.g. "dental clinics in Dubai".
 * A body with no `local_results` and no `error` is an empty list.
 * UNTESTED: what a search with no results returns (it may be an `error`
 * message). Such an error is thrown as a failure until that is tested.
 */
export async function searchMaps(query: string): Promise<MapsBusiness[]> {
  const key = requireEnv("SERPAPI_API_KEY");
  const body = await get(
    SEARCH_URL,
    { engine: "google_maps", type: "search", q: query },
    key,
  );
  const parsed = mapsSchema.safeParse(body);
  if (!parsed.success) throw badShape(SERVICE, "Google Maps results");
  return (parsed.data.local_results ?? []).map((r) => ({
    title: r.title,
    type: r.type,
    phone: r.phone,
    website: r.website,
    rating: r.rating,
    reviews: r.reviews,
    address: r.address,
    placeId: r.place_id,
  }));
}

const accountSchema = z.object({
  total_searches_left: z.number().optional(),
  plan_searches_left: z.number().optional(),
  plan_name: z.string().optional(),
});

/** Uses only the free Account info call. Never runs a search (a search costs a credit). */
export async function healthCheck(): Promise<HealthResult> {
  const key = optionalEnv("SERPAPI_API_KEY");
  if (!key) return off("serpapi", "SERPAPI_API_KEY");
  return timed("serpapi", async () => {
    const body = await get(ACCOUNT_URL, {}, key);
    const parsed = accountSchema.safeParse(body);
    if (!parsed.success) throw badShape(SERVICE, "account info");
    const { total_searches_left, plan_name } = parsed.data;
    const parts: string[] = [];
    if (total_searches_left !== undefined) {
      parts.push(`${total_searches_left} searches left`);
    }
    if (plan_name) parts.push(`plan ${plan_name}`);
    return parts.length ? parts.join(", ") : "Account reachable";
  });
}
