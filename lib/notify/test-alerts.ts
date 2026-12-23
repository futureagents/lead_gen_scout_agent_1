// Real test sends: one email, one Telegram message, one WhatsApp template.
// These run ONLY from the "Send test alert" buttons on the API Health page.
// They are not health checks and nothing else may call them.
import "server-only";

import { optionalEnv, type ServerEnvName } from "@/lib/env.server";
import { off, timed, type HealthResult } from "@/lib/health-types";

import { sendEmail } from "./resend";
import { sendPlainMessage } from "./telegram";
import { sendWhatsAppTemplate } from "./twilio";

export type TestAlertChannel = "email" | "telegram" | "whatsapp";

function firstMissing(names: ServerEnvName[]): ServerEnvName | undefined {
  return names.find((name) => !optionalEnv(name));
}

async function sendTestEmail(): Promise<HealthResult> {
  const missing = firstMissing([
    "RESEND_API_KEY",
    "RESEND_FROM",
    "TEST_EMAIL_TO",
  ]);
  if (missing) return off("email", missing);
  const to = optionalEnv("TEST_EMAIL_TO")!;
  return timed("email", async () => {
    await sendEmail({
      to,
      subject: "Scout test alert",
      html: "<p><b>Scout test alert.</b> Email alerts work.</p>",
    });
    return "Test email sent. Check your inbox.";
  });
}

async function sendTestTelegram(): Promise<HealthResult> {
  const missing = firstMissing(["TELEGRAM_BOT_TOKEN", "TEST_TELEGRAM_CHAT_ID"]);
  if (missing) return off("telegram", missing);
  const chatId = optionalEnv("TEST_TELEGRAM_CHAT_ID")!;
  return timed("telegram", async () => {
    await sendPlainMessage({
      chatId,
      text: "Scout test alert. Telegram alerts work.",
    });
    return "Test message sent. Check Telegram.";
  });
}

async function sendTestWhatsApp(): Promise<HealthResult> {
  const missing = firstMissing([
    "TWILIO_ACCOUNT_SID",
    "TWILIO_AUTH_TOKEN",
    "TWILIO_WHATSAPP_FROM",
    "TWILIO_ALERT_CONTENT_SID",
    "TEST_WHATSAPP_TO",
  ]);
  if (missing) return off("whatsapp", missing);
  const to = optionalEnv("TEST_WHATSAPP_TO")!;
  return timed("whatsapp", async () => {
    // The same two template variables as the tested call in docs/api-tests.md.
    await sendWhatsAppTemplate({
      to,
      variables: { "1": "Scout test alert", "2": "WhatsApp alerts work" },
    });
    return "Test message queued. Check WhatsApp.";
  });
}

export async function sendTestAlert(
  channel: TestAlertChannel,
): Promise<HealthResult> {
  if (channel === "email") return sendTestEmail();
  if (channel === "telegram") return sendTestTelegram();
  return sendTestWhatsApp();
}
