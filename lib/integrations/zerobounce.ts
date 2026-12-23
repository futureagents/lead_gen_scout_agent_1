// ZeroBounce client: checks that an email address is real.
// The key goes in the query string (the tested form), so the URL is never
// put in an error or a log. fetchJson blanks the key if it is echoed back.
import "server-only";
import { z } from "zod";
import { requireEnv, optionalEnv } from "@/lib/env.server";
import { fetchJson, IntegrationError, badShape } from "@/lib/integrations/http";
import { off, timed, type HealthResult } from "@/lib/health-types";

const SERVICE = "ZeroBounce";
const BASE = "https://api.zerobounce.net/v2";

export type ZeroBounceStatus =
  | "valid"
  | "invalid"
  | "catch-all"
  | "unknown"
  | "spamtrap"
  | "abuse"
  | "do_not_mail";

export type EmailValidation = {
  address: string;
  /** One of ZeroBounceStatus, or the service's own text if it is new to us. */
  status: ZeroBounceStatus | (string & {});
  subStatus: string;
  freeEmail: boolean;
  didYouMean: string;
};

const validateSchema = z.object({
  address: z.string().nullish(),
  status: z.string(),
  sub_status: z.string().nullish(),
  free_email: z.boolean().nullish(),
  did_you_mean: z.string().nullish(),
});

/** A 200 answer can still carry an error. The message never includes the key. */
function failIfError(body: unknown, key: string): void {
  if (body && typeof body === "object" && "error" in body) {
    const raw = (body as { error: unknown }).error;
    const text = typeof raw === "string" ? raw.split(key).join("[hidden]") : "";
    throw new IntegrationError(
      SERVICE,
      `${SERVICE} refused the request${text ? `: ${text.slice(0, 120)}` : "."}`,
    );
  }
}

async function call(
  path: string,
  params: Record<string, string>,
  key: string,
): Promise<unknown> {
  const query = new URLSearchParams({ api_key: key, ...params });
  const body = await fetchJson(SERVICE, `${BASE}${path}?${query.toString()}`, {
    secrets: [key],
  });
  failIfError(body, key);
  return body;
}

/** Costs one ZeroBounce credit. */
export async function validateEmail(email: string): Promise<EmailValidation> {
  const key = requireEnv("ZEROBOUNCE_API_KEY");
  const body = await call("/validate", { email, ip_address: "" }, key);
  const parsed = validateSchema.safeParse(body);
  if (!parsed.success) throw badShape(SERVICE, "validate");
  const r = parsed.data;
  return {
    address: r.address ?? email,
    status: r.status,
    subStatus: r.sub_status ?? "",
    freeEmail: r.free_email ?? false,
    didYouMean: r.did_you_mean ?? "",
  };
}

/** Calls only getcredits (free). Never runs a validation. */
export async function healthCheck(): Promise<HealthResult> {
  if (!optionalEnv("ZEROBOUNCE_API_KEY")) {
    return off("zerobounce", "ZEROBOUNCE_API_KEY");
  }
  return timed("zerobounce", async () => {
    const key = requireEnv("ZEROBOUNCE_API_KEY");
    const body = await call("/getcredits", {}, key);
    // The field names were not recorded in docs/api-tests.md, so stay defensive.
    const parsed = z.record(z.string(), z.unknown()).safeParse(body);
    if (!parsed.success) throw badShape(SERVICE, "getcredits");
    const raw = parsed.data.Credits ?? parsed.data.credits;
    const credits =
      typeof raw === "number"
        ? raw
        : typeof raw === "string" && raw.trim() !== ""
          ? Number(raw)
          : undefined;
    if (credits === undefined || Number.isNaN(credits)) return "Key accepted";
    if (credits < 0) throw new IntegrationError(SERVICE, "Key not accepted");
    return `${credits} credits left`;
  });
}
