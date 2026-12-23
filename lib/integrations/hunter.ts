// Hunter client: domain search, email finder and the free account check.
// Fields marked "tested" in docs/api-tests.md are required; the rest are optional.
import "server-only";
import { z } from "zod";
import { optionalEnv, requireEnv } from "@/lib/env.server";
import { off, timed, type HealthResult } from "@/lib/health-types";
import { badShape, fetchJson } from "./http";

const BASE = "https://api.hunter.io/v2";

export type HunterPerson = {
  email: string;
  type: string | null;
  position: string | null;
  confidence: number | null;
  firstName: string | null;
  lastName: string | null;
  seniority: string | null;
  department: string | null;
  linkedin: string | null;
};

export type HunterEmail = {
  email: string;
  score: number | null;
  position: string | null;
};

const domainSearchSchema = z.object({
  data: z.object({
    emails: z
      .array(
        z.object({
          value: z.string(), // tested
          type: z.string().nullish(),
          position: z.string().nullish(),
          confidence: z.number().nullish(),
          first_name: z.string().nullish(),
          last_name: z.string().nullish(),
          seniority: z.string().nullish(),
          department: z.string().nullish(),
          linkedin: z.string().nullish(),
        }),
      )
      .nullish(),
  }),
});

const emailFinderSchema = z.object({
  data: z.object({
    email: z.string().nullish(),
    score: z.number().nullish(),
    position: z.string().nullish(),
  }),
});

const requestCount = z.object({
  used: z.number().nullish(),
  available: z.number().nullish(),
});

const accountSchema = z.object({
  data: z.object({
    plan_name: z.string().nullish(),
    requests: z
      .object({
        searches: requestCount.nullish(),
        verifications: requestCount.nullish(),
        credits: requestCount.nullish(),
      })
      .nullish(),
  }),
});

async function call(path: string, params?: Record<string, string>) {
  const key = requireEnv("HUNTER_API_KEY");
  const query = params ? `?${new URLSearchParams(params).toString()}` : "";
  return fetchJson("Hunter", `${BASE}${path}${query}`, {
    headers: { "X-API-KEY": key },
    secrets: [key],
  });
}

/** All known people at a company. Costs one search when it returns a result. */
export async function domainSearch(domain: string): Promise<HunterPerson[]> {
  const parsed = domainSearchSchema.safeParse(
    await call("/domain-search", { domain }),
  );
  if (!parsed.success) throw badShape("Hunter", "domain search: data.emails");
  return (parsed.data.data.emails ?? []).map((e) => ({
    email: e.value,
    type: e.type ?? null,
    position: e.position ?? null,
    confidence: e.confidence ?? null,
    firstName: e.first_name?.trim() || null,
    lastName: e.last_name?.trim() || null,
    seniority: e.seniority ?? null,
    department: e.department ?? null,
    linkedin: e.linkedin ?? null,
  }));
}

/** One person's email. Null when Hunter found nobody (no credit charged). */
export async function emailFinder(input: {
  domain: string;
  firstName: string;
  lastName: string;
}): Promise<HunterEmail | null> {
  const parsed = emailFinderSchema.safeParse(
    await call("/email-finder", {
      domain: input.domain,
      first_name: input.firstName,
      last_name: input.lastName,
    }),
  );
  if (!parsed.success) throw badShape("Hunter", "email finder: data");
  const { email, score, position } = parsed.data.data;
  if (!email) return null;
  return { email, score: score ?? null, position: position ?? null };
}

/** Free "Account info" call only. Never spends a search or a credit. */
export async function healthCheck(): Promise<HealthResult> {
  if (!optionalEnv("HUNTER_API_KEY")) return off("hunter", "HUNTER_API_KEY");
  return timed("hunter", async () => {
    const parsed = accountSchema.safeParse(await call("/account"));
    if (!parsed.success) throw badShape("Hunter", "account: data");
    const { plan_name, requests } = parsed.data.data;
    const parts: string[] = [];
    if (plan_name) parts.push(`Plan ${plan_name}`);
    const s = requests?.searches;
    if (s && typeof s.available === "number") {
      parts.push(
        typeof s.used === "number"
          ? `${Math.max(s.available - s.used, 0)} of ${s.available} searches left`
          : `${s.available} searches available`,
      );
    }
    return parts.length ? parts.join(", ") : "Account reachable";
  });
}
