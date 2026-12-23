import type { Metadata } from "next";
import { Suspense } from "react";

import { LoadError, PageHeader } from "@/components/app/page-parts";
import { SettingsForm } from "@/components/app/settings-form";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Settings · Scout" };

export default function SettingsPage() {
  return (
    <>
      <PageHeader
        title="Settings"
        description="Tell Scout what you sell, who to look for and how to alert you."
      />
      <Suspense fallback={<SettingsSkeleton />}>
        <Settings />
      </Suspense>
    </>
  );
}

async function Settings() {
  const user = await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select(
      "services, target_niches, target_countries, demand_keywords, booking_link, pagespeed_enabled, alert_threshold, daily_alert_cap, daily_cost_cap_usd, email_alerts_on, telegram_chat_id, whatsapp_number, whatsapp_consent_at, display_currency, demand_watch_interval_minutes",
    )
    .eq("user_id", user.id)
    .maybeSingle();

  if (error || !data) return <LoadError what="your settings" />;

  const { telegram_chat_id, ...profile } = data;
  return (
    <SettingsForm
      profile={{ ...profile, telegram_linked: Boolean(telegram_chat_id) }}
    />
  );
}

function SettingsSkeleton() {
  return (
    <div
      className="flex flex-col gap-6"
      role="status"
      aria-label="Loading your settings"
      aria-busy="true"
    >
      {[3, 5, 5, 2].map((fields, card) => (
        <div
          key={card}
          className="flex flex-col gap-5 rounded-xl p-4 ring-1 ring-foreground/10"
        >
          <div className="flex flex-col gap-2">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
          {Array.from({ length: fields }, (_, i) => (
            <div key={i} className="flex flex-col gap-2">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-8 w-full" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
