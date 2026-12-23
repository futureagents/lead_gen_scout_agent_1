"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";

import { useCities } from "@/components/app/leads/use-cities";
import { RunPanel } from "@/components/app/run-panel";
import { SearchSelect } from "@/components/app/search-select";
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
import { COMMON_INDUSTRIES } from "@/lib/industries";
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
  /** The industries saved in Settings, first in the list. */
  niches: string[];
  countries: CountryOption[];
  /** The first country saved in Settings, or empty. */
  defaultCountry: string;
}) {
  const router = useRouter();
  const mission = useMission("prospect");
  const { runId } = mission;
  const [niche, setNiche] = useState<string | null>(null);
  const [country, setCountry] = useState<string | null>(defaultCountry || null);
  const [city, setCity] = useState<string | null>(null);
  const { cities, state: cityState } = useCities(country);
  const [panelOpen, setPanelOpen] = useState(false);
  const [endedRunId, setEndedRunId] = useState<string | null>(null);
  const [problem, setProblem] = useState<{
    field: Field;
    message: string;
  } | null>(null);

  const nicheOptions = useMemo(() => {
    const saved = new Set(niches.map((name) => name.toLowerCase()));
    return [
      ...new Set(niches),
      ...COMMON_INDUSTRIES.filter((name) => !saved.has(name.toLowerCase())),
    ].map((name) => ({ value: name, label: name }));
  }, [niches]);
  const countryOptions = useMemo(
    () =>
      countries.map(({ code, name, aliases }) => ({
        value: code,
        label: name,
        aliases: [...aliases, code],
      })),
    [countries],
  );
  const cityOptions = useMemo(
    () => cities.map((name) => ({ value: name, label: name })),
    [cities],
  );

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
    const values = {
      niche: niche ?? "",
      country: country ?? "",
      city: city ?? "",
      limit: Number(String(form.get("limit") ?? "").trim()),
    };

    const missing: { field: Field; message: string } | null =
      values.niche.length < 2
        ? { field: "niche", message: "Choose or type an industry." }
        : !values.country
          ? { field: "country", message: "Choose a country." }
          : values.city.length < 2
            ? { field: "city", message: "Choose or type a city." }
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
          <div className="flex min-w-0 flex-col gap-2">
            <Label htmlFor="niche">Industry</Label>
            <SearchSelect
              id="niche"
              value={niche}
              onChange={setNiche}
              options={nicheOptions}
              placeholder="Choose or type"
              allowCustom
              {...invalid("niche")}
            />
            {message("niche")}
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <Label htmlFor="country">Country</Label>
            <SearchSelect
              id="country"
              value={country}
              onChange={(next) => {
                if (next === country) return;
                setCountry(next);
                // A city belongs to its country.
                setCity(null);
              }}
              options={countryOptions}
              placeholder="Choose a country"
              emptyText="No country with that name."
              {...invalid("country")}
            />
            {message("country")}
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <Label htmlFor="city">City</Label>
            <SearchSelect
              // A new country starts with an empty field and its own list.
              key={country ?? "none"}
              id="city"
              value={city}
              onChange={setCity}
              options={cityOptions}
              placeholder={
                country ? "Choose or type" : "Choose a country first"
              }
              allowCustom
              disabled={!country}
              emptyText={
                cityState === "loading"
                  ? "Loading the cities…"
                  : cityState === "failed"
                    ? "The city list did not load. Type the city."
                    : "No cities listed. Type the city."
              }
              {...invalid("city")}
            />
            {message("city")}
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
        <p className="text-xs text-muted-foreground">
          City names from{" "}
          <a
            href="https://www.geonames.org"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-4 hover:no-underline"
          >
            GeoNames
          </a>{" "}
          (CC BY 4.0).
        </p>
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
