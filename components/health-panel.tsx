"use client";

import { useState, useTransition } from "react";

import {
  runChecksAction,
  sendTestAlertAction,
} from "@/app/(app)/health/actions";
import { RunViewer } from "@/components/app/run-viewer";
import { useMission } from "@/components/app/use-mission";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  HEALTH_SERVICES,
  healthStatus,
  type HealthResult,
} from "@/lib/health-types";

const SERVICE_NAMES: Record<string, string> = {
  anthropic: "Anthropic (Claude)",
  serpapi: "SerpAPI",
  firecrawl: "Firecrawl",
  freelancer: "Freelancer.com",
  hunter: "Hunter",
  zerobounce: "ZeroBounce",
  pagespeed: "Google PageSpeed",
  resend: "Resend (email)",
  telegram: "Telegram",
  twilio: "Twilio WhatsApp",
};

const CHANNELS = [
  { id: "email", label: "Send test email" },
  { id: "telegram", label: "Send test Telegram message" },
  { id: "whatsapp", label: "Send test WhatsApp message" },
] as const;

type Channel = (typeof CHANNELS)[number]["id"];

function StatusBadge({ result }: { result?: HealthResult }) {
  if (!result) return <Badge variant="outline">Not checked</Badge>;
  const status = healthStatus(result);
  if (status === "OK") return <Badge>OK</Badge>;
  if (status === "Off") return <Badge variant="secondary">Off</Badge>;
  return <Badge variant="destructive">Failed</Badge>;
}

function seconds(ms: number): string {
  return ms > 0 ? `${(ms / 1000).toFixed(1)} s` : "";
}

export function HealthPanel() {
  const loopTest = useMission("health");
  const [results, setResults] = useState<HealthResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, startChecking] = useTransition();
  const [sending, setSending] = useState<Channel | null>(null);
  const [sent, setSent] = useState<Partial<Record<Channel, HealthResult>>>({});

  function runChecks() {
    setError(null);
    startChecking(async () => {
      try {
        setResults(await runChecksAction());
      } catch {
        setError("The checks could not run. Reload the page and try again.");
      }
    });
  }

  async function sendTest(channel: Channel) {
    setSending(channel);
    try {
      const result = await sendTestAlertAction(channel);
      setSent((previous) => ({ ...previous, [channel]: result }));
    } catch {
      setSent((previous) => ({
        ...previous,
        [channel]: {
          service: channel,
          ok: false,
          ms: 0,
          detail: "The test could not run. Reload the page and try again.",
        },
      }));
    } finally {
      setSending(null);
    }
  }

  const byService = new Map(results?.map((r) => [r.service, r]));

  return (
    <div className="flex flex-col gap-10">
      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={runChecks} disabled={checking}>
            {checking ? "Running checks…" : "Run checks"}
          </Button>
          <p className="text-sm text-muted-foreground">
            Each check is free and sends nothing. The speed check can take up to
            30 seconds.
          </p>
        </div>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Service</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Time</TableHead>
              <TableHead>Detail</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {HEALTH_SERVICES.map((service) => {
              const result = byService.get(service);
              return (
                <TableRow key={service}>
                  <TableCell className="font-medium">
                    {SERVICE_NAMES[service] ?? service}
                  </TableCell>
                  <TableCell>
                    <StatusBadge result={result} />
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {result ? seconds(result.ms) : ""}
                  </TableCell>
                  <TableCell className="whitespace-normal text-muted-foreground">
                    {result?.detail ?? ""}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </section>

      <section className="flex flex-col gap-4">
        <div>
          <h2 className="text-lg font-semibold">Test the agent loop</h2>
          <p className="text-sm text-muted-foreground">
            Runs a tiny mission: Claude checks your test email address once and
            saves nothing. It makes one real Claude call and uses one ZeroBounce
            credit. It runs only when you click it.
          </p>
        </div>
        <div>
          <Button
            variant="outline"
            onClick={() => loopTest.start()}
            disabled={loopTest.starting}
          >
            {loopTest.starting ? "Starting the test…" : "Test the agent loop"}
          </Button>
        </div>
        {loopTest.error?.startsWith("Off:") ? (
          <p role="alert" className="flex items-center gap-2 text-sm">
            <Badge variant="secondary">Off</Badge>
            <span className="text-muted-foreground">{loopTest.error}</span>
          </p>
        ) : loopTest.error ? (
          <p role="alert" className="text-sm text-destructive">
            {loopTest.error}
          </p>
        ) : null}
        {loopTest.runId ? (
          <div className="rounded-xl border p-4">
            <RunViewer runId={loopTest.runId} />
          </div>
        ) : null}
      </section>

      <section className="flex flex-col gap-4">
        <div>
          <h2 className="text-lg font-semibold">Send test alert</h2>
          <p className="text-sm text-muted-foreground">
            These send one real message to your own test address or number. They
            run only when you click them.
          </p>
        </div>
        <ul className="flex flex-col gap-3">
          {CHANNELS.map((channel) => {
            const result = sent[channel.id];
            return (
              <li
                key={channel.id}
                className="flex flex-wrap items-center gap-3"
              >
                <Button
                  variant="outline"
                  onClick={() => sendTest(channel.id)}
                  disabled={sending !== null}
                >
                  {sending === channel.id ? "Sending…" : channel.label}
                </Button>
                {result ? (
                  <span className="flex items-center gap-2 text-sm">
                    <StatusBadge result={result} />
                    <span className="text-muted-foreground">
                      {result.detail}
                    </span>
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
