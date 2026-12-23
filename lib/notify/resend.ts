// Resend client: email alerts to the app's own user.
import "server-only";

import { z } from "zod";

import { fetchJson, IntegrationError, badShape } from "@/lib/integrations/http";
import { off, timed, type HealthResult } from "@/lib/health-types";
import { optionalEnv, requireEnv } from "@/lib/env.server";

const SERVICE = "Resend";
const BASE = "https://api.resend.com";

const sendSchema = z.object({ id: z.string() });
const domainsSchema = z.object({ data: z.array(z.unknown()) });

/**
 * Sends one email to the address it is given, from RESEND_FROM.
 * Only for alerts to the app's own user. Never use it to write to a lead.
 */
export async function sendEmail(input: {
  to: string;
  subject: string;
  html: string;
}): Promise<{ id: string }> {
  const key = requireEnv("RESEND_API_KEY");
  const from = requireEnv("RESEND_FROM");
  const raw = await fetchJson(SERVICE, `${BASE}/emails`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    json: { from, to: [input.to], subject: input.subject, html: input.html },
    secrets: [key],
  });
  const parsed = sendSchema.safeParse(raw);
  if (!parsed.success) throw badShape(SERVICE, "missing id");
  return { id: parsed.data.id };
}

function isSendingOnlyKey(error: unknown): boolean {
  if (!(error instanceof IntegrationError) || error.status !== 401)
    return false;
  return (
    error.code === "restricted_api_key" ||
    error.message.includes("restricted_api_key") ||
    error.message.toLowerCase().includes("restricted to only send emails")
  );
}

/** Checks the key with "List domains". Never sends an email. */
export async function healthCheck(): Promise<HealthResult> {
  const key = optionalEnv("RESEND_API_KEY");
  if (!key) return off("resend", "RESEND_API_KEY");

  const result = await timed("resend", async () => {
    try {
      const raw = await fetchJson(SERVICE, `${BASE}/domains?limit=1`, {
        headers: { Authorization: `Bearer ${key}` },
        secrets: [key],
      });
      const parsed = domainsSchema.safeParse(raw);
      if (!parsed.success) throw badShape(SERVICE, "missing data list");
      const n = parsed.data.data.length;
      return `Key works (${n} ${n === 1 ? "domain" : "domains"})`;
    } catch (error) {
      if (isSendingOnlyKey(error)) return "Key works (sending-only key)";
      throw error;
    }
  });

  if (result.ok && !optionalEnv("RESEND_FROM")) {
    return { ...result, detail: `${result.detail} · RESEND_FROM is not set` };
  }
  return result;
}
