// Twilio WhatsApp client for Scout's alerts.
//
// This messages ONLY the app's own user, with their consent (whatsapp_consent_at,
// checked by the caller before it gets here), never a lead.
// Template messages only: there is deliberately no way to send a free-form Body.
import "server-only";

import { z } from "zod";
import { optionalEnv, requireEnv } from "@/lib/env.server";
import { off, timed, type HealthResult } from "@/lib/health-types";
import { badShape, fetchJson, IntegrationError } from "@/lib/integrations/http";

const SERVICE = "Twilio";
const API_BASE = "https://api.twilio.com/2010-04-01/Accounts";

// Plain-English reasons for the error codes seen in docs/api-tests.md.
const KNOWN_CODES: Record<string, string> = {
  "21654":
    "Twilio needs an approved message template (ContentSid). Free-form messages are not allowed.",
  "21604":
    "Twilio did not get a phone number to send to (the To number is empty).",
  "63015":
    "This phone has not joined the Twilio WhatsApp Sandbox yet. Send the join code from that phone first.",
  "63016":
    "The 24-hour window is closed, so WhatsApp only allows an approved template here. Reply to the number first or use an approved template.",
};

function explain(code: string | undefined): string | undefined {
  return code ? KNOWN_CODES[code] : undefined;
}

function authHeader(sid: string, token: string): Record<string, string> {
  const basic = Buffer.from(`${sid}:${token}`).toString("base64");
  return { Authorization: `Basic ${basic}` };
}

const sendResponse = z.object({
  sid: z.string(),
  status: z.string(),
  error_code: z.union([z.string(), z.number()]).nullish(),
  error_message: z.string().nullish(),
});

export type WhatsAppSendResult = { sid: string; status: string };

/**
 * Sends one approved-template WhatsApp message to the app's own user.
 * `to` is E.164 (+ and digits). `variables` is keyed "1", "2", ...
 */
export async function sendWhatsAppTemplate(input: {
  to: string;
  variables: Record<string, string>;
}): Promise<WhatsAppSendResult> {
  if (!/^\+\d{6,15}$/.test(input.to)) {
    throw new Error(
      "The WhatsApp number must start with + followed by digits only, for example +919876543210.",
    );
  }

  const sid = requireEnv("TWILIO_ACCOUNT_SID");
  const authToken = requireEnv("TWILIO_AUTH_TOKEN");
  const configuredFrom = requireEnv("TWILIO_WHATSAPP_FROM");
  const contentSid = requireEnv("TWILIO_ALERT_CONTENT_SID");
  const from = configuredFrom.startsWith("whatsapp:")
    ? configuredFrom
    : `whatsapp:${configuredFrom}`;

  let raw: unknown;
  try {
    raw = await fetchJson(
      SERVICE,
      `${API_BASE}/${encodeURIComponent(sid)}/Messages.json`,
      {
        method: "POST",
        headers: authHeader(sid, authToken),
        form: {
          From: from,
          To: `whatsapp:${input.to}`,
          ContentSid: contentSid,
          ContentVariables: JSON.stringify(input.variables),
        },
        secrets: [authToken],
      },
    );
  } catch (error) {
    if (error instanceof IntegrationError) {
      const reason = explain(error.code);
      if (reason) {
        throw new IntegrationError(SERVICE, `${SERVICE}: ${reason}`, {
          status: error.status,
          code: error.code,
        });
      }
    }
    throw error;
  }

  const parsed = sendResponse.safeParse(raw);
  if (!parsed.success) throw badShape(SERVICE, "sid and status are missing");

  const { error_code: errorCode, error_message: errorMessage } = parsed.data;
  if (errorCode !== null && errorCode !== undefined) {
    const code = String(errorCode);
    throw new IntegrationError(
      SERVICE,
      `${SERVICE}: ${
        explain(code) ??
        `the message failed (error ${code})${errorMessage ? `: ${errorMessage.slice(0, 150)}` : "."}`
      }`,
      { code },
    );
  }

  return { sid: parsed.data.sid, status: parsed.data.status };
}

const accountResponse = z.object({
  friendly_name: z.string(),
  status: z.string(),
});

/** Fetches the account (GET, sends nothing). Never calls Messages.json. */
export async function healthCheck(): Promise<HealthResult> {
  const names = [
    "TWILIO_ACCOUNT_SID",
    "TWILIO_AUTH_TOKEN",
    "TWILIO_WHATSAPP_FROM",
    "TWILIO_ALERT_CONTENT_SID",
  ] as const;
  for (const name of names) {
    if (!optionalEnv(name)) return off("twilio", name);
  }

  return timed("twilio", async () => {
    const sid = requireEnv("TWILIO_ACCOUNT_SID");
    const authToken = requireEnv("TWILIO_AUTH_TOKEN");
    const raw = await fetchJson(
      SERVICE,
      `${API_BASE}/${encodeURIComponent(sid)}.json`,
      {
        method: "GET",
        headers: authHeader(sid, authToken),
        secrets: [authToken],
      },
    );
    const parsed = accountResponse.safeParse(raw);
    if (!parsed.success)
      throw badShape(SERVICE, "friendly_name and status are missing");
    if (parsed.data.status !== "active") {
      throw new Error(
        `Account ${parsed.data.friendly_name} is ${parsed.data.status}, not active`,
      );
    }
    return `Account ${parsed.data.friendly_name} is ${parsed.data.status}`;
  });
}
