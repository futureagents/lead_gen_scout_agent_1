"use client";

import { useState, useTransition, type ReactNode } from "react";

import { saveSettings } from "@/app/(app)/settings/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { ProfileRow } from "@/lib/database.types";
import { formatDay } from "@/lib/format";
import {
  DISPLAY_CURRENCIES,
  type SettingsField,
  type SettingsState,
} from "@/lib/settings";

export type SettingsProfile = Pick<
  ProfileRow,
  | "services"
  | "target_niches"
  | "target_countries"
  | "demand_keywords"
  | "booking_link"
  | "pagespeed_enabled"
  | "alert_threshold"
  | "daily_alert_cap"
  | "daily_cost_cap_usd"
  | "email_alerts_on"
  | "whatsapp_number"
  | "whatsapp_consent_at"
  | "display_currency"
  | "demand_watch_interval_minutes"
> & { telegram_linked: boolean };

const INTERVAL_ITEMS = [
  { value: "15", label: "Every 15 minutes" },
  { value: "30", label: "Every 30 minutes" },
  { value: "60", label: "Every hour" },
];

const CURRENCY_ITEMS = DISPLAY_CURRENCIES.map((code) => ({
  value: code,
  label: code,
}));

function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p className="text-sm text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

function SwitchRow({
  name,
  label,
  hint,
  defaultChecked,
}: {
  name: string;
  label: string;
  hint: string;
  defaultChecked: boolean;
}) {
  return (
    <label className="flex items-start justify-between gap-4">
      <span className="flex flex-col gap-1">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-sm text-muted-foreground">{hint}</span>
      </span>
      <Switch name={name} defaultChecked={defaultChecked} className="mt-0.5" />
    </label>
  );
}

export function SettingsForm({ profile }: { profile: SettingsProfile }) {
  const [state, setState] = useState<SettingsState>({ status: "idle" });
  const [consentAt, setConsentAt] = useState(profile.whatsapp_consent_at);
  const [pending, startTransition] = useTransition();
  const errors = state.fieldErrors ?? {};

  function invalid(field: SettingsField) {
    return errors[field]
      ? { "aria-invalid": true, "aria-describedby": `${field}-error` }
      : {};
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      try {
        const result = await saveSettings(formData);
        setState(result);
        if (result.status === "saved") {
          setConsentAt(result.whatsappConsentAt ?? null);
        }
      } catch {
        setState({
          status: "error",
          message: "Your settings could not be saved. Try again in a moment.",
        });
      }
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      onChange={() => {
        if (state.status === "saved") setState({ status: "idle" });
      }}
      noValidate
      className="flex flex-col gap-6"
    >
      <Card>
        <CardHeader>
          <CardTitle>My Services</CardTitle>
          <CardDescription>
            What you sell. Scout uses this to judge who is a good match.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <Field
            id="services"
            label="What you build for clients"
            hint="Plain words work best. Example: AI chatbots, WhatsApp automation, voice agents for clinics."
            error={errors.services}
          >
            <Textarea
              id="services"
              name="services"
              rows={4}
              maxLength={2000}
              defaultValue={profile.services}
              {...invalid("services")}
            />
          </Field>
          <Field
            id="booking_link"
            label="Booking link"
            hint="Optional. The link where a client can book a call with you."
            error={errors.booking_link}
          >
            <Input
              id="booking_link"
              name="booking_link"
              type="url"
              inputMode="url"
              placeholder="https://"
              defaultValue={profile.booking_link ?? ""}
              {...invalid("booking_link")}
            />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Targets</CardTitle>
          <CardDescription>
            Who Scout looks for and where. Separate entries with commas.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <Field
            id="target_niches"
            label="Industries"
            hint="Example: dental clinics, real estate agencies, law firms."
            error={errors.target_niches}
          >
            <Textarea
              id="target_niches"
              name="target_niches"
              rows={2}
              defaultValue={profile.target_niches.join(", ")}
              {...invalid("target_niches")}
            />
          </Field>
          <Field
            id="target_countries"
            label="Countries"
            hint="Example: United Arab Emirates, India, United Kingdom."
            error={errors.target_countries}
          >
            <Textarea
              id="target_countries"
              name="target_countries"
              rows={2}
              defaultValue={profile.target_countries.join(", ")}
              {...invalid("target_countries")}
            />
          </Field>
          <Field
            id="demand_keywords"
            label="Keywords to watch"
            hint="Words people use when they ask for your work. Example: chatbot, AI agent, n8n automation."
            error={errors.demand_keywords}
          >
            <Textarea
              id="demand_keywords"
              name="demand_keywords"
              rows={2}
              defaultValue={profile.demand_keywords.join(", ")}
              {...invalid("demand_keywords")}
            />
          </Field>
          <Field
            id="demand_watch_interval_minutes"
            label="How often to check for new requests"
            hint="Scout checks Freelancer.com and Reddit this often."
            error={errors.demand_watch_interval_minutes}
          >
            <Select
              name="demand_watch_interval_minutes"
              items={INTERVAL_ITEMS}
              defaultValue={String(profile.demand_watch_interval_minutes)}
            >
              <SelectTrigger
                id="demand_watch_interval_minutes"
                className="w-full sm:w-64"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {INTERVAL_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <SwitchRow
            name="pagespeed_enabled"
            label="Check website speed"
            hint="Scout tests how fast each lead's website loads. Slow sites can be a sign they need help."
            defaultChecked={profile.pagespeed_enabled}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Alerts</CardTitle>
          <CardDescription>
            When and where Scout tells you about a strong match.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              id="alert_threshold"
              label="Alert me at this score or higher"
              hint="From 0 to 100. Hot leads score 70 or more."
              error={errors.alert_threshold}
            >
              <Input
                id="alert_threshold"
                name="alert_threshold"
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                step={1}
                defaultValue={profile.alert_threshold}
                {...invalid("alert_threshold")}
              />
            </Field>
            <Field
              id="daily_alert_cap"
              label="Most alerts per day"
              hint="From 0 to 100. Use 0 to pause all alerts."
              error={errors.daily_alert_cap}
            >
              <Input
                id="daily_alert_cap"
                name="daily_alert_cap"
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                step={1}
                defaultValue={profile.daily_alert_cap}
                {...invalid("daily_alert_cap")}
              />
            </Field>
          </div>
          <SwitchRow
            name="email_alerts_on"
            label="Email alerts"
            hint="Send alerts to the email you log in with."
            defaultChecked={profile.email_alerts_on}
          />
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium">Telegram</span>
              <span className="text-sm text-muted-foreground">
                {profile.telegram_linked
                  ? "Your Telegram account is linked."
                  : "Not linked yet. Linking from this page is coming soon."}
              </span>
            </div>
            <Badge variant={profile.telegram_linked ? "default" : "outline"}>
              {profile.telegram_linked ? "Linked" : "Not linked"}
            </Badge>
          </div>
          <Field
            id="whatsapp_number"
            label="WhatsApp number"
            hint="Optional. Include the country code, like +971501234567."
            error={errors.whatsapp_number}
          >
            <Input
              id="whatsapp_number"
              name="whatsapp_number"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="+"
              className="sm:w-64"
              defaultValue={profile.whatsapp_number ?? ""}
              {...invalid("whatsapp_number")}
            />
          </Field>
          <SwitchRow
            name="whatsapp_consent"
            label="I agree to get WhatsApp alerts on this number"
            hint={
              consentAt
                ? `You agreed on ${formatDay(consentAt)}. Turn this off to stop WhatsApp alerts.`
                : "Scout sends WhatsApp alerts only after you agree."
            }
            defaultChecked={Boolean(profile.whatsapp_consent_at)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Limits</CardTitle>
          <CardDescription>
            Keep Scout&apos;s spending under control.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 sm:grid-cols-2">
          <Field
            id="daily_cost_cap_usd"
            label="Daily spend limit (US dollars)"
            hint="When Scout reaches this amount, the rest of the work waits for tomorrow."
            error={errors.daily_cost_cap_usd}
          >
            <Input
              id="daily_cost_cap_usd"
              name="daily_cost_cap_usd"
              type="number"
              inputMode="decimal"
              min={0}
              max={1000}
              step={0.01}
              defaultValue={profile.daily_cost_cap_usd}
              {...invalid("daily_cost_cap_usd")}
            />
          </Field>
          <Field
            id="display_currency"
            label="Show budgets in"
            hint="Job budgets are also shown in this currency."
            error={errors.display_currency}
          >
            <Select
              name="display_currency"
              items={CURRENCY_ITEMS}
              defaultValue={profile.display_currency}
            >
              <SelectTrigger id="display_currency" className="w-full sm:w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CURRENCY_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save settings"}
        </Button>
        <p aria-live="polite" className="text-sm">
          {state.status === "saved" ? (
            <span className="font-medium text-emerald-700 dark:text-emerald-400">
              Saved
            </span>
          ) : state.status === "error" ? (
            <span className="text-destructive">{state.message}</span>
          ) : null}
        </p>
      </div>
    </form>
  );
}
