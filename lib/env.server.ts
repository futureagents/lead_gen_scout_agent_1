// The only place that reads secret environment variables.
// Values are read when asked for, not at import time, so the build works
// without real keys. Never log what these functions return.
import "server-only";

export type ServerEnvName =
  | "SUPABASE_SECRET_KEY"
  | "ANTHROPIC_API_KEY"
  | "SERPAPI_API_KEY"
  | "FIRECRAWL_API_KEY"
  | "FREELANCER_ENABLED"
  | "HUNTER_API_KEY"
  | "ZEROBOUNCE_API_KEY"
  | "PAGESPEED_API_KEY"
  | "RESEND_API_KEY"
  | "RESEND_FROM"
  | "TELEGRAM_BOT_TOKEN"
  | "TELEGRAM_WEBHOOK_SECRET"
  | "TWILIO_ACCOUNT_SID"
  | "TWILIO_AUTH_TOKEN"
  | "TWILIO_WHATSAPP_FROM"
  | "TWILIO_ALERT_CONTENT_SID"
  | "CRON_SECRET"
  | "APP_URL"
  | "TEST_EMAIL_TO"
  | "TEST_TELEGRAM_CHAT_ID"
  | "TEST_WHATSAPP_TO";

/** Returns the value, or undefined when it is empty or not set. */
export function optionalEnv(name: ServerEnvName): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

/** Returns the value, or throws an error that names the variable (never its value). */
export function requireEnv(name: ServerEnvName): string {
  const value = optionalEnv(name);
  if (!value) {
    throw new Error(
      `Missing environment variable ${name}. Add it to .env.local.`,
    );
  }
  return value;
}
