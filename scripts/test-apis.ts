// npm run test:apis
// Prints the same table as the API Health page. Every check is free and sends
// nothing. There is no option here that sends an email or a message: test
// sends exist only as buttons on the API Health page.
import { loadEnvConfig } from "@next/env";

async function main() {
  // Loads the env files the same way Next.js does. Values are never printed.
  loadEnvConfig(process.cwd(), true, { info: () => {}, error: console.error });

  const { runHealthChecks } = await import("../lib/health");
  const { healthStatus } = await import("../lib/health-types");

  const results = await runHealthChecks();
  const rows = results.map((result) => ({
    service: result.service,
    status: healthStatus(result),
    time: result.ms > 0 ? `${(result.ms / 1000).toFixed(1)} s` : "",
    detail: result.detail,
  }));

  const width = (key: "service" | "status" | "time", title: string) =>
    Math.max(title.length, ...rows.map((row) => row[key].length));
  const w = {
    service: width("service", "Service"),
    status: width("status", "Status"),
    time: width("time", "Time"),
  };
  const line = (
    service: string,
    status: string,
    time: string,
    detail: string,
  ) =>
    `${service.padEnd(w.service)}  ${status.padEnd(w.status)}  ${time.padStart(w.time)}  ${detail}`;

  console.log("");
  console.log(line("Service", "Status", "Time", "Detail"));
  console.log(
    line(
      "-".repeat(w.service),
      "-".repeat(w.status),
      "-".repeat(w.time),
      "------",
    ),
  );
  for (const row of rows) {
    console.log(line(row.service, row.status, row.time, row.detail));
  }
  console.log("");

  const failed = rows.filter((row) => row.status === "Failed").length;
  const offCount = rows.filter((row) => row.status === "Off").length;
  console.log(
    `${rows.length - failed - offCount} OK, ${offCount} off, ${failed} failed.`,
  );
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error(
    error instanceof Error ? error.message : "The checks could not run.",
  );
  process.exit(1);
});
