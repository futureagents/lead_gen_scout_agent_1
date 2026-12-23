"use client";

import { ChevronDownIcon, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { RunPanel } from "@/components/app/run-panel";
import { useMission } from "@/components/app/use-mission";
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
import type { CountryOption } from "@/lib/countries";
import { createClient } from "@/lib/supabase/client";

const MAX_LEADS = 10;
const CHECK_EVERY_MS = 5_000;
/** A run is cut off by the server after 5 minutes, so stop waiting after this. */
const GIVE_UP_MS = 6 * 60 * 1000;

type Field = "niche" | "city" | "country" | "limit";

export function FindLeads({
  niches,
  countries,
  defaultCountry,
}: {
  /** The industries saved in Settings, offered as suggestions. */
  niches: string[];
  countries: CountryOption[];
  /** The first country saved in Settings, or empty. */
  defaultCountry: string;
}) {
  const router = useRouter();
  const mission = useMission("prospect");
  const { runId } = mission;
  const [panelOpen, setPanelOpen] = useState(false);
  const [endedRunId, setEndedRunId] = useState<string | null>(null);
  const [problem, setProblem] = useState<{
    field: Field;
    message: string;
  } | null>(null);

  const running = runId !== null && runId !== endedRunId;
  const inBackground = running && !panelOpen;

  // With the panel closed nothing else watches the run, so check on it here
  // and refresh the table when it is over.
  useEffect(() => {
    if (!inBackground || !runId) return;
    const timer = setInterval(async () => {
      const { data } = await createClient()
        .from("runs")
        .select("status")
        .eq("id", runId)
        .maybeSingle();
      if (data && data.status !== "running") {
        setEndedRunId(runId);
        router.refresh();
      }
    }, CHECK_EVERY_MS);
    return () => clearInterval(timer);
  }, [inBackground, runId, router]);

  useEffect(() => {
    if (!runId) return;
    const timer = setTimeout(() => {
      setEndedRunId(runId);
      router.refresh();
    }, GIVE_UP_MS);
    return () => clearTimeout(timer);
  }, [runId, router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: Field) => String(form.get(name) ?? "").trim();
    const values = {
      niche: text("niche"),
      city: text("city"),
      country: text("country"),
      limit: Number(text("limit")),
    };

    const missing: { field: Field; message: string } | null =
      values.niche.length < 2
        ? { field: "niche", message: "Enter an industry, like dental clinics." }
        : values.city.length < 2
          ? { field: "city", message: "Enter a city, like Dubai." }
          : !values.country
            ? { field: "country", message: "Choose a country." }
            : !Number.isInteger(values.limit) ||
                values.limit < 1 ||
                values.limit > MAX_LEADS
              ? {
                  field: "limit",
                  message: `Enter a whole number from 1 to ${MAX_LEADS}.`,
                }
              : null;
    setProblem(missing);
    if (missing) return;
    if (await mission.start(values)) setPanelOpen(true);
  }

  const invalid = (field: Field) =>
    problem?.field === field
      ? { "aria-invalid": true, "aria-describedby": `${field}-error` }
      : {};
  const message = (field: Field) =>
    problem?.field === field ? (
      <p id={`${field}-error`} className="text-sm text-destructive">
        {problem.message}
      </p>
    ) : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Find Leads</CardTitle>
        <CardDescription>
          Scout searches the web for businesses in one industry and one city,
          reads their websites and saves the real ones. It never contacts them.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <form
          onSubmit={handleSubmit}
          noValidate
          className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-[2fr_1.5fr_1.5fr_6rem_auto]"
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="niche">Industry</Label>
            <Input
              id="niche"
              name="niche"
              list="niche-suggestions"
              placeholder="dental clinics"
              maxLength={120}
              autoComplete="off"
              {...invalid("niche")}
            />
            <datalist id="niche-suggestions">
              {niches.map((niche) => (
                <option key={niche} value={niche} />
              ))}
            </datalist>
            {message("niche")}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="city">City</Label>
            <Input
              id="city"
              name="city"
              placeholder="Dubai"
              maxLength={120}
              autoComplete="off"
              {...invalid("city")}
            />
            {message("city")}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="country">Country</Label>
            {/* The browser's own list: type to jump to a country, and it works well on phones. */}
            <div className="relative">
              <select
                id="country"
                name="country"
                defaultValue={defaultCountry}
                className="h-8 w-full min-w-0 appearance-none rounded-lg border border-input bg-transparent pr-8 pl-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30"
                {...invalid("country")}
              >
                <option value="">Choose a country</option>
                {countries.map(({ code, name }) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
              <ChevronDownIcon
                className="pointer-events-none absolute top-2 right-2 size-4 text-muted-foreground"
                aria-hidden="true"
              />
            </div>
            {message("country")}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="limit">How many</Label>
            <Input
              id="limit"
              name="limit"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_LEADS}
              step={1}
              defaultValue={MAX_LEADS}
              {...invalid("limit")}
            />
            {message("limit")}
          </div>
          <Button
            type="submit"
            disabled={mission.starting || running}
            className="sm:col-span-2 lg:col-span-1 lg:mt-5.5"
          >
            <Search aria-hidden="true" />
            {mission.starting
              ? "Starting…"
              : running
                ? "Searching…"
                : "Find Leads"}
          </Button>
        </form>
        {mission.error ? (
          <p role="alert" className="text-sm text-destructive">
            {mission.error}
          </p>
        ) : null}
        {inBackground ? (
          <div
            role="status"
            className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground"
          >
            Scout is still searching. New leads show up here when it is done.
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPanelOpen(true)}
            >
              Show progress
            </Button>
          </div>
        ) : null}
      </CardContent>
      <RunPanel
        runId={panelOpen ? runId : null}
        title="Finding leads"
        onClose={() => setPanelOpen(false)}
        onEnd={(end) => {
          setEndedRunId(end.runId);
          router.refresh();
        }}
      />
    </Card>
  );
}
