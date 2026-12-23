// Firecrawl client: search, map, scrape (text and JSON), credit balance.
// Endpoints and fields are copied from docs/api-tests.md.
import "server-only";
import { z } from "zod";
import { requireEnv, optionalEnv } from "@/lib/env.server";
import { fetchJson, IntegrationError, badShape } from "@/lib/integrations/http";
import { off, timed, type HealthResult } from "@/lib/health-types";

const SERVICE = "Firecrawl";
const BASE = "https://api.firecrawl.dev/v2";
const SCRAPE_TIMEOUT_MS = 60_000;

// Every response may carry success: false, even on HTTP 200.
const base = {
  success: z.boolean().optional(),
  error: z.string().nullish(),
  code: z.string().nullish(),
};

const searchSchema = z.object({
  ...base,
  data: z
    .object({
      web: z
        .array(
          z.object({
            title: z.string().nullish(),
            url: z.string().nullish(),
            description: z.string().nullish(),
          }),
        )
        .nullish(),
    })
    .nullish(),
});

const mapSchema = z.object({
  ...base,
  links: z
    .array(z.union([z.string(), z.object({ url: z.string().nullish() })]))
    .nullish(),
});

const scrapeSchema = z.object({
  ...base,
  data: z
    .object({
      markdown: z.string().nullish(),
      links: z.array(z.string()).nullish(),
      json: z.record(z.string(), z.unknown()).nullish(),
    })
    .nullish(),
});

const creditSchema = z.object({
  ...base,
  data: z
    .object({
      remainingCredits: z.number().nullish(),
      planCredits: z.number().nullish(),
    })
    .nullish(),
});

async function call<
  S extends z.ZodType<{
    success?: boolean;
    error?: string | null;
    code?: string | null;
  }>,
>(
  what: string,
  schema: S,
  path: string,
  json: unknown | undefined,
  timeoutMs?: number,
): Promise<z.infer<S>> {
  const key = requireEnv("FIRECRAWL_API_KEY");
  const raw = await fetchJson(SERVICE, `${BASE}${path}`, {
    method: json === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${key}` },
    json,
    timeoutMs,
    secrets: [key],
  });
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw badShape(SERVICE, what);
  if (parsed.data.success === false) {
    throw new IntegrationError(
      SERVICE,
      `${SERVICE} could not finish the ${what}${
        parsed.data.error ? `: ${parsed.data.error.slice(0, 150)}` : "."
      }`,
      { code: parsed.data.code ?? undefined },
    );
  }
  return parsed.data;
}

export type SearchResult = { title: string; url: string; description: string };

export async function search(args: {
  query: string;
  limit?: number;
  country?: string;
  location?: string;
  includeDomains?: string[];
  tbs?: string;
}): Promise<SearchResult[]> {
  const body: Record<string, unknown> = { query: args.query };
  if (args.limit !== undefined) body.limit = args.limit;
  if (args.country) body.country = args.country;
  if (args.location) body.location = args.location;
  if (args.includeDomains?.length) body.includeDomains = args.includeDomains;
  if (args.tbs) body.sources = [{ type: "web", tbs: args.tbs }];

  const data = await call("search", searchSchema, "/search", body);
  const out: SearchResult[] = [];
  for (const r of data.data?.web ?? []) {
    if (!r.url) continue;
    out.push({
      title: r.title ?? "",
      url: r.url,
      description: r.description ?? "",
    });
  }
  return out;
}

export async function mapSite(args: {
  url: string;
  search?: string;
}): Promise<string[]> {
  const body: Record<string, unknown> = { url: args.url };
  if (args.search) body.search = args.search;
  const data = await call("site map", mapSchema, "/map", body);
  const out: string[] = [];
  for (const item of data.links ?? []) {
    const url = typeof item === "string" ? item : item.url;
    if (url) out.push(url);
  }
  return out;
}

export async function scrapeMarkdown(
  url: string,
): Promise<{ markdown: string; links: string[] }> {
  const data = await call(
    "page read",
    scrapeSchema,
    "/scrape",
    { url, formats: ["markdown", "links"] },
    SCRAPE_TIMEOUT_MS,
  );
  return {
    markdown: data.data?.markdown ?? "",
    links: data.data?.links ?? [],
  };
}

export async function scrapeJson(args: {
  url: string;
  prompt: string;
  schema: Record<string, unknown>;
}): Promise<Record<string, unknown>> {
  const data = await call(
    "page extract",
    scrapeSchema,
    "/scrape",
    {
      url: args.url,
      formats: [{ type: "json", prompt: args.prompt, schema: args.schema }],
    },
    SCRAPE_TIMEOUT_MS,
  );
  return data.data?.json ?? {};
}

/** Credit balance only. Never searches or scrapes. */
export async function healthCheck(): Promise<HealthResult> {
  if (!optionalEnv("FIRECRAWL_API_KEY")) {
    return off("firecrawl", "FIRECRAWL_API_KEY");
  }
  return timed("firecrawl", async () => {
    const data = await call(
      "credit balance",
      creditSchema,
      "/team/credit-usage",
      undefined,
    );
    const left = data.data?.remainingCredits;
    if (typeof left !== "number") throw badShape(SERVICE, "credit balance");
    return `${left} credits left`;
  });
}
