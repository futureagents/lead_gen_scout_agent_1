// Freelancer.com client. Public API, no key needed.
// Not a model tool: lib/demand/gather.ts calls these functions directly.
// No filtering here (the 72-hour and 30-bid rules belong to gather.ts).
import "server-only";

import { z } from "zod";

import { optionalEnv } from "@/lib/env.server";
import { badShape, fetchJson, IntegrationError } from "@/lib/integrations/http";
import { offBecause, timed, type HealthResult } from "@/lib/health-types";

const SERVICE = "Freelancer";
const BASE = "https://www.freelancer.com/api/projects/0.1/projects";

export type FreelancerProject = {
  id: number;
  title: string;
  /** "fixed", "hourly" or another string the service sends. */
  type?: string;
  description?: string;
  budgetMin?: number;
  budgetMax?: number;
  /** Currency code, e.g. "USD". */
  currency?: string;
  bidCount?: number;
  /** Unix seconds. */
  timeSubmitted?: number;
  url?: string;
};

// Only id and title are required. Everything else may be missing or null.
const projectSchema = z.object({
  id: z.number(),
  title: z.string(),
  type: z.string().nullish(),
  description: z.string().nullish(),
  budget: z
    .object({
      minimum: z.number().nullish(),
      maximum: z.number().nullish(),
    })
    .nullish(),
  currency: z.object({ code: z.string().nullish() }).nullish(),
  bid_stats: z.object({ bid_count: z.number().nullish() }).nullish(),
  time_submitted: z.number().nullish(),
  seo_url: z.string().nullish(),
});

const searchSchema = z.object({
  status: z.string(),
  result: z.object({ projects: z.array(projectSchema) }),
});

const oneSchema = z.object({
  status: z.string(),
  result: projectSchema,
});

type RawProject = z.infer<typeof projectSchema>;

function toProject(raw: RawProject): FreelancerProject {
  return {
    id: raw.id,
    title: raw.title,
    type: raw.type ?? undefined,
    description: raw.description ?? undefined,
    budgetMin: raw.budget?.minimum ?? undefined,
    budgetMax: raw.budget?.maximum ?? undefined,
    currency: raw.currency?.code ?? undefined,
    bidCount: raw.bid_stats?.bid_count ?? undefined,
    timeSubmitted: raw.time_submitted ?? undefined,
    url: raw.seo_url
      ? `https://www.freelancer.com/projects/${raw.seo_url}`
      : undefined,
  };
}

/** False only when FREELANCER_ENABLED is the word "false" (any letter case). */
export function isEnabled(): boolean {
  return optionalEnv("FREELANCER_ENABLED")?.toLowerCase() !== "false";
}

function assertEnabled(): void {
  if (!isEnabled()) {
    throw new IntegrationError(SERVICE, "Freelancer is switched off.");
  }
}

function assertSuccess(body: unknown): void {
  const status =
    body && typeof body === "object"
      ? (body as Record<string, unknown>).status
      : undefined;
  if (status !== "success") {
    throw new IntegrationError(SERVICE, "Freelancer reported a failure.");
  }
}

export async function searchProjects(input: {
  query: string;
  limit?: number;
}): Promise<FreelancerProject[]> {
  assertEnabled();
  const params = new URLSearchParams({
    query: input.query,
    limit: String(input.limit ?? 20),
    full_description: "true",
  });
  const body = await fetchJson(SERVICE, `${BASE}/active/?${params.toString()}`);
  assertSuccess(body);
  const parsed = searchSchema.safeParse(body);
  if (!parsed.success) throw badShape(SERVICE, "project list");
  return parsed.data.result.projects.map(toProject);
}

export async function getProject(id: number): Promise<FreelancerProject> {
  assertEnabled();
  if (!Number.isInteger(id) || id <= 0) {
    throw new IntegrationError(
      SERVICE,
      "Project id must be a positive whole number.",
    );
  }
  const body = await fetchJson(SERVICE, `${BASE}/${id}/?full_description=true`);
  assertSuccess(body);
  const parsed = oneSchema.safeParse(body);
  if (!parsed.success) throw badShape(SERVICE, "project");
  return toProject(parsed.data.result);
}

export async function healthCheck(): Promise<HealthResult> {
  if (!isEnabled()) {
    return offBecause("freelancer", "FREELANCER_ENABLED is false");
  }
  return timed("freelancer", async () => {
    await searchProjects({ query: "automation", limit: 1 });
    return "Search works (no key needed)";
  });
}
