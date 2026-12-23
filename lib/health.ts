// One health check per service. Every check is a call that is free and sends
// nothing: a credit balance, account info, a model list, getMe.
// Nothing in this file can send an email or a message. Real test sends live in
// lib/notify/test-alerts.ts and run only from a button the user clicks.
import "server-only";

import { healthCheck as anthropic } from "@/lib/integrations/anthropic";
import { healthCheck as firecrawl } from "@/lib/integrations/firecrawl";
import { healthCheck as freelancer } from "@/lib/integrations/freelancer";
import { healthCheck as hunter } from "@/lib/integrations/hunter";
import { healthCheck as pagespeed } from "@/lib/integrations/pagespeed";
import { healthCheck as serpapi } from "@/lib/integrations/serpapi";
import { healthCheck as zerobounce } from "@/lib/integrations/zerobounce";
import { healthCheck as resend } from "@/lib/notify/resend";
import { healthCheck as telegram } from "@/lib/notify/telegram";
import { healthCheck as twilio } from "@/lib/notify/twilio";

import {
  HEALTH_SERVICES,
  type HealthResult,
  type HealthService,
} from "./health-types";

const CHECKS: Record<HealthService, () => Promise<HealthResult>> = {
  anthropic,
  serpapi,
  firecrawl,
  freelancer,
  hunter,
  zerobounce,
  pagespeed,
  resend,
  telegram,
  twilio,
};

/** Runs every check at the same time. Never throws: a broken check is a Failed row. */
export async function runHealthChecks(): Promise<HealthResult[]> {
  return Promise.all(
    HEALTH_SERVICES.map(async (service) => {
      const started = Date.now();
      try {
        const result = await CHECKS[service]();
        return { ...result, service };
      } catch (error) {
        return {
          service,
          ok: false,
          ms: Date.now() - started,
          detail: error instanceof Error ? error.message : "Unknown error",
        };
      }
    }),
  );
}
