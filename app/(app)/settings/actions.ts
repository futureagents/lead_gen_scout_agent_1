"use server";

import { getCurrentUser } from "@/lib/auth";
import {
  settingsSchema,
  type SettingsField,
  type SettingsState,
} from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

/** Checks the Settings form and saves it to the signed-in user's profile. */
export async function saveSettings(formData: FormData): Promise<SettingsState> {
  const user = await getCurrentUser();
  if (!user) return { status: "error", message: "Please log in again." };

  const parsed = settingsSchema.safeParse({
    services: text(formData, "services"),
    booking_link: text(formData, "booking_link"),
    target_niches: text(formData, "target_niches"),
    target_countries: text(formData, "target_countries"),
    demand_keywords: text(formData, "demand_keywords"),
    demand_watch_interval_minutes: text(
      formData,
      "demand_watch_interval_minutes",
    ),
    pagespeed_enabled: formData.has("pagespeed_enabled"),
    alert_threshold: text(formData, "alert_threshold"),
    daily_alert_cap: text(formData, "daily_alert_cap"),
    email_alerts_on: formData.has("email_alerts_on"),
    whatsapp_number: text(formData, "whatsapp_number"),
    whatsapp_consent: formData.has("whatsapp_consent"),
    daily_cost_cap_usd: text(formData, "daily_cost_cap_usd"),
    display_currency: text(formData, "display_currency"),
  });

  if (!parsed.success) {
    const fieldErrors: SettingsState["fieldErrors"] = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as SettingsField | undefined;
      if (field && !fieldErrors[field]) fieldErrors[field] = issue.message;
    }
    return {
      status: "error",
      message: "Some fields need a fix. Nothing was saved.",
      fieldErrors,
    };
  }

  const { whatsapp_consent, ...values } = parsed.data;
  const failed: SettingsState = {
    status: "error",
    message: "Your settings could not be saved. Try again in a moment.",
  };

  try {
    const supabase = await createClient();

    const current = await supabase
      .from("profiles")
      .select("whatsapp_number, whatsapp_consent_at")
      .eq("user_id", user.id)
      .maybeSingle();
    if (current.error) {
      console.error("Settings: profile read failed:", current.error.message);
      return failed;
    }
    if (!current.data) {
      return {
        status: "error",
        message:
          "We could not find your profile. Check that the database is set up, then try again.",
      };
    }

    // Consent belongs to one number. Keep the old date only when the number
    // is the same and consent was already given.
    const sameNumber = current.data.whatsapp_number === values.whatsapp_number;
    const whatsapp_consent_at = !whatsapp_consent
      ? null
      : sameNumber && current.data.whatsapp_consent_at
        ? current.data.whatsapp_consent_at
        : new Date().toISOString();

    const saved = await supabase
      .from("profiles")
      .update({ ...values, whatsapp_consent_at })
      .eq("user_id", user.id)
      .select("user_id");
    if (saved.error || saved.data.length === 0) {
      console.error(
        "Settings: profile save failed:",
        saved.error?.message ?? "no row was updated",
      );
      return failed;
    }

    return {
      status: "saved",
      message: "Saved",
      whatsappConsentAt: whatsapp_consent_at,
    };
  } catch (error) {
    console.error(
      "Settings: save failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return failed;
  }
}
