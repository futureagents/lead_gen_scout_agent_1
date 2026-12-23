// The shape of one health check result, and small helpers to build one.
// No secrets here, so the API Health page (a browser component) may import it.

/** Every service with a health check, in the order the table shows them. */
export const HEALTH_SERVICES = [
  "anthropic",
  "serpapi",
  "firecrawl",
  "freelancer",
  "hunter",
  "zerobounce",
  "pagespeed",
  "resend",
  "telegram",
  "twilio",
] as const;

export type HealthService = (typeof HEALTH_SERVICES)[number];

export type HealthResult = {
  service: string;
  ok: boolean;
  ms: number;
  detail: string;
};

/** A service that is switched off because a variable is empty. Not a failure. */
export function off(service: string, envName: string): HealthResult {
  return { service, ok: false, ms: 0, detail: `Off: ${envName} is not set` };
}

/** A service switched off for another reason, e.g. "FREELANCER_ENABLED is false". */
export function offBecause(service: string, reason: string): HealthResult {
  return { service, ok: false, ms: 0, detail: `Off: ${reason}` };
}

export function isOff(result: HealthResult): boolean {
  return result.detail.startsWith("Off:");
}

export type HealthStatus = "OK" | "Off" | "Failed";

export function healthStatus(result: HealthResult): HealthStatus {
  if (result.ok) return "OK";
  return isOff(result) ? "Off" : "Failed";
}

/**
 * Runs one check and times it. `run` returns the detail text on success and
 * throws on failure. The error message becomes the detail.
 */
export async function timed(
  service: string,
  run: () => Promise<string>,
): Promise<HealthResult> {
  const started = Date.now();
  try {
    const detail = await run();
    return { service, ok: true, ms: Date.now() - started, detail };
  } catch (error) {
    return {
      service,
      ok: false,
      ms: Date.now() - started,
      detail: error instanceof Error ? error.message : "Unknown error",
    };
  }
}
