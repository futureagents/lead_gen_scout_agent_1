// Google PageSpeed Insights client: mobile performance score for a website.
import "server-only";

import { z } from "zod";

import { badShape, fetchJson } from "@/lib/integrations/http";
import { requireEnv, optionalEnv } from "@/lib/env.server";
import { off, timed, type HealthResult } from "@/lib/health-types";

const SERVICE = "PageSpeed";
const ENDPOINT = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";
// The call takes 10 to 30 seconds.
const TIMEOUT_MS = 60_000;

const responseSchema = z.object({
  lighthouseResult: z.object({
    categories: z.object({
      performance: z.object({ score: z.number().min(0).max(1) }),
    }),
  }),
});

/** Mobile performance score of a page, a whole number from 0 to 100. */
export async function mobileScore(url: string): Promise<number> {
  const key = requireEnv("PAGESPEED_API_KEY");
  const query = new URLSearchParams({ url, strategy: "mobile", key });
  const body = await fetchJson(SERVICE, `${ENDPOINT}?${query.toString()}`, {
    timeoutMs: TIMEOUT_MS,
    secrets: [key],
  });
  const parsed = responseSchema.safeParse(body);
  if (!parsed.success) {
    throw badShape(SERVICE, "no mobile performance score");
  }
  return Math.round(
    parsed.data.lighthouseResult.categories.performance.score * 100,
  );
}

export async function healthCheck(): Promise<HealthResult> {
  if (!optionalEnv("PAGESPEED_API_KEY")) {
    return off("pagespeed", "PAGESPEED_API_KEY");
  }
  return timed("pagespeed", async () => {
    const score = await mobileScore("https://example.com");
    return `Works (example.com scored ${score})`;
  });
}
