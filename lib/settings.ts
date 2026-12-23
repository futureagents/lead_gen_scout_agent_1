// The Settings form: its fields, limits and zod checks.
// No secrets here, so the form (client) and the save action (server) share it.
import { z } from "zod";

import type { DisplayCurrency } from "@/lib/database.types";

export const DISPLAY_CURRENCIES = [
  "USD",
  "INR",
  "EUR",
  "GBP",
  "AUD",
  "CAD",
  "AED",
  "SGD",
] as const satisfies readonly DisplayCurrency[];

export const WATCH_INTERVALS = ["15", "30", "60"] as const;

export const LIST_MAX_ITEMS = 30;
export const LIST_ITEM_MAX_LENGTH = 80;

/** "a, b\nc" becomes ["a", "b", "c"]: trimmed, no blanks, no repeats. */
export function splitList(text: string): string[] {
  const seen = new Set<string>();
  const items: string[] = [];
  for (const part of text.split(/[,\n]/)) {
    const item = part.trim().replace(/\s+/g, " ");
    const key = item.toLowerCase();
    if (!item || seen.has(key)) continue;
    seen.add(key);
    items.push(item);
  }
  return items;
}

function listField(label: string) {
  return z
    .string()
    .transform(splitList)
    .pipe(
      z
        .array(
          z
            .string()
            .max(
              LIST_ITEM_MAX_LENGTH,
              `Keep each entry in ${label} under ${LIST_ITEM_MAX_LENGTH} characters.`,
            ),
        )
        .max(LIST_MAX_ITEMS, `Use at most ${LIST_MAX_ITEMS} ${label}.`),
    );
}

function wholeNumber(label: string, min: number, max: number) {
  return z
    .string()
    .trim()
    .regex(/^\d{1,6}$/, `${label} must be a whole number.`)
    .transform(Number)
    .pipe(
      z
        .number()
        .min(min, `${label} must be ${min} or more.`)
        .max(max, `${label} must be ${max} or less.`),
    );
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export const settingsSchema = z
  .object({
    services: z.string().trim().max(2000, "Keep this under 2,000 characters."),
    booking_link: z
      .string()
      .trim()
      .max(500, "This link is too long.")
      .refine(
        (value) => value === "" || isHttpUrl(value),
        "Enter a full link that starts with https://",
      )
      .transform((value) => value || null),
    target_niches: listField("niches"),
    target_countries: listField("countries"),
    demand_keywords: listField("keywords"),
    demand_watch_interval_minutes: z
      .enum(WATCH_INTERVALS, "Pick 15, 30 or 60 minutes.")
      .transform((value) => Number(value) as 15 | 30 | 60),
    pagespeed_enabled: z.boolean(),
    alert_threshold: wholeNumber("The alert score", 0, 100),
    daily_alert_cap: wholeNumber("Alerts per day", 0, 100),
    email_alerts_on: z.boolean(),
    whatsapp_number: z
      .string()
      .transform((value) => value.replace(/[\s\-().]/g, ""))
      .refine(
        (value) => value === "" || /^\+[1-9][0-9]{6,14}$/.test(value),
        "Use the full number with country code, like +971501234567.",
      )
      .transform((value) => value || null),
    whatsapp_consent: z.boolean(),
    daily_cost_cap_usd: z
      .string()
      .trim()
      .regex(
        /^\d{1,4}(\.\d{1,2})?$/,
        "Enter an amount in US dollars, like 2 or 2.50.",
      )
      .transform(Number)
      .pipe(z.number().max(1000, "The daily limit must be 1,000 or less.")),
    display_currency: z.enum(
      DISPLAY_CURRENCIES,
      "Pick a currency from the list.",
    ),
  })
  .superRefine((values, context) => {
    if (values.whatsapp_consent && !values.whatsapp_number) {
      context.addIssue({
        code: "custom",
        path: ["whatsapp_number"],
        message: "Add your WhatsApp number first.",
      });
    }
  });

export type SettingsField = keyof z.input<typeof settingsSchema>;

export type SettingsState = {
  status: "idle" | "saved" | "error";
  message?: string;
  fieldErrors?: Partial<Record<SettingsField, string>>;
  /** Set after a save so the form can show the new consent date. */
  whatsappConsentAt?: string | null;
};
