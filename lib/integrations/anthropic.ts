// The Anthropic client. The agent loop (lib/agent/runAgent.ts) will use
// getAnthropic(); for now only the health check does.
import "server-only";

import Anthropic from "@anthropic-ai/sdk";

import { optionalEnv, requireEnv } from "@/lib/env.server";
import { off, timed, type HealthResult } from "@/lib/health-types";

let client: Anthropic | undefined;

export function getAnthropic(): Anthropic {
  client ??= new Anthropic({ apiKey: requireEnv("ANTHROPIC_API_KEY") });
  return client;
}

/** Lists one model. Free: it runs no model and uses no tokens. */
export async function healthCheck(): Promise<HealthResult> {
  if (!optionalEnv("ANTHROPIC_API_KEY")) {
    return off("anthropic", "ANTHROPIC_API_KEY");
  }
  return timed("anthropic", async () => {
    try {
      const page = await getAnthropic().models.list(
        { limit: 1 },
        { timeout: 15_000, maxRetries: 0 },
      );
      return page.data.length > 0
        ? "Key works (models list answered)"
        : "Key works (no models listed)";
    } catch (error) {
      // Build our own message so nothing from the request is repeated.
      if (error instanceof Anthropic.APIError && error.status) {
        throw new Error(
          error.status === 401
            ? "Anthropic did not accept the key (401)."
            : `Anthropic answered ${error.status}.`,
        );
      }
      throw new Error("Could not reach Anthropic.");
    }
  });
}
