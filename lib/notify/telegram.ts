// Telegram client: alerts with 👍/👎 buttons, plus the getMe health check.
// Only calls `sendMessage` and `getMe` (the two calls written in docs/api-tests.md).
//
// These functions message ONLY the app's own user (their linked chat), never a lead.
// The bot token is part of every URL: the URL is never put in an error or a log,
// and the token is passed as a secret so fetchJson blanks it if it is echoed back.
import "server-only";

import { z } from "zod";

import { badShape, fetchJson, IntegrationError } from "@/lib/integrations/http";
import { requireEnv, optionalEnv } from "@/lib/env.server";
import { off, timed, type HealthResult } from "@/lib/health-types";

const SERVICE = "Telegram";

/**
 * Escapes text for parse_mode "HTML" (&, <, >).
 * Callers MUST escape any outside text (lead names, titles, web text) before
 * putting it in `text`. Only their own markup tags (<b>, <a>) go in unescaped.
 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

// Telegram wraps every answer. ok:false is a failure even on HTTP 200.
const failureSchema = z.object({
  ok: z.literal(false),
  error_code: z.number().optional(),
  description: z.string().optional(),
});

const sendSchema = z.object({
  ok: z.literal(true),
  // `message_id` under `result` is not written in docs/api-tests.md, so optional.
  result: z.object({ message_id: z.number().optional() }).optional(),
});

const getMeSchema = z.object({
  ok: z.literal(true),
  result: z.object({
    id: z.number().optional(),
    is_bot: z.boolean().optional(),
    first_name: z.string().optional(),
    username: z.string().optional(),
  }),
});

/** Throws if Telegram answered with { ok: false }. */
function throwIfFailed(body: unknown): void {
  const failed = failureSchema.safeParse(body);
  if (!failed.success) return;
  const { error_code, description } = failed.data;
  throw new IntegrationError(
    SERVICE,
    `${SERVICE} refused the request${error_code ? ` (${error_code})` : ""}${
      description ? `: ${description.slice(0, 150)}` : "."
    }`,
    { code: error_code === undefined ? undefined : String(error_code) },
  );
}

type InlineButton =
  { text: string; callback_data: string } | { text: string; url: string };

async function sendMessage(
  chatId: string | number,
  text: string,
  inlineKeyboard?: InlineButton[][],
): Promise<{ messageId?: number }> {
  const token = requireEnv("TELEGRAM_BOT_TOKEN");
  const body = await fetchJson(
    SERVICE,
    `https://api.telegram.org/bot${token}/sendMessage`,
    {
      method: "POST",
      secrets: [token],
      json: {
        chat_id: chatId,
        text,
        parse_mode: "HTML",
        ...(inlineKeyboard
          ? { reply_markup: { inline_keyboard: inlineKeyboard } }
          : {}),
      },
    },
  );
  throwIfFailed(body);
  const parsed = sendSchema.safeParse(body);
  if (!parsed.success) throw badShape(SERVICE, "sendMessage answer");
  return { messageId: parsed.data.result?.message_id };
}

/**
 * Sends one lead alert to the app's own user, with the only buttons Decision 7
 * allows: 👍 Good lead, 👎 Not for me, and (when openUrl is given) Open.
 * `text` is HTML: escape outside text with escapeHtml().
 */
export async function sendAlertMessage(input: {
  chatId: string | number;
  text: string;
  itemId: string;
  openUrl?: string;
}): Promise<{ messageId?: number }> {
  const keyboard: InlineButton[][] = [
    [
      { text: "👍 Good lead", callback_data: `good:${input.itemId}` },
      { text: "👎 Not for me", callback_data: `bad:${input.itemId}` },
    ],
  ];
  if (input.openUrl) keyboard.push([{ text: "Open", url: input.openUrl }]);
  return sendMessage(input.chatId, input.text, keyboard);
}

/** Same call with no buttons (the test alert). `text` is HTML: use escapeHtml(). */
export async function sendPlainMessage(input: {
  chatId: string | number;
  text: string;
}): Promise<{ messageId?: number }> {
  return sendMessage(input.chatId, input.text);
}

/** Health check: calls ONLY getMe (sends nothing). */
export async function healthCheck(): Promise<HealthResult> {
  if (!optionalEnv("TELEGRAM_BOT_TOKEN")) {
    return off("telegram", "TELEGRAM_BOT_TOKEN");
  }
  return timed("telegram", async () => {
    const token = requireEnv("TELEGRAM_BOT_TOKEN");
    const body = await fetchJson(
      SERVICE,
      `https://api.telegram.org/bot${token}/getMe`,
      { secrets: [token] },
    );
    throwIfFailed(body);
    const parsed = getMeSchema.safeParse(body);
    if (!parsed.success) throw badShape(SERVICE, "getMe answer");
    const username = parsed.data.result.username;
    return username ? `Bot @${username} answers` : "Bot answers";
  });
}
