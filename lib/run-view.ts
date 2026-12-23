// What the live view of a run shows. Shared by GET /api/runs/[runId], the Runs
// page and the browser components, so nothing secret belongs here.
import type {
  Json,
  Mission,
  RunRow,
  RunStatus,
  RunStepRow,
  RunStepStatus,
} from "@/lib/database.types";

export type RunStepView = {
  stepNo: number;
  /** Null for the model's final answer. */
  tool: string | null;
  status: RunStepStatus;
  /** Short plain text. It can hold web text: never render it as HTML. */
  input: string | null;
  result: string | null;
  error: string | null;
  ms: number | null;
  costUsd: number;
};

export type RunView = {
  id: string;
  mission: Mission;
  status: RunStatus;
  /** Still "running" in the database, but the server stopped working on it. */
  cutOff: boolean;
  startedAt: string;
  finishedAt: string | null;
  /** The server's clock when it answered. The browser's clock can be wrong. */
  serverNow: string;
  /** Tool calls the model asked for. Steps done by code are not counted. */
  toolCalls: number;
  costUsd: number;
  error: string | null;
  summary: string | null;
  stats: Json | null;
  /** Only the steps after the number in ?after=, in order. */
  steps: RunStepView[];
};

/**
 * The routes that run missions stop after 5 minutes, so a run that is still
 * "running" after this long was cut off. Same limit as lib/agent/launch.ts.
 */
const CUT_OFF_AFTER_MS = 6 * 60 * 1000;

export function isCutOff(
  run: { status: RunStatus; started_at: string },
  now: number,
): boolean {
  return (
    run.status === "running" &&
    now - Date.parse(run.started_at) > CUT_OFF_AFTER_MS
  );
}

const MISSION_NAMES: Record<Mission, string> = {
  demand_watch: "Demand Watch",
  prospect: "Prospect",
  enrich: "Enrich",
  assess: "Assess",
  health: "Health check",
};

export function missionName(mission: Mission): string {
  return MISSION_NAMES[mission] ?? mission;
}

export type StatusLabel = {
  label: string;
  variant: "default" | "secondary" | "destructive" | "outline";
};

export function statusLabel(status: RunStatus, cutOff: boolean): StatusLabel {
  if (cutOff) return { label: "Cut off", variant: "destructive" };
  switch (status) {
    case "running":
      return { label: "Running", variant: "secondary" };
    case "done":
      return { label: "Done", variant: "default" };
    case "failed":
      return { label: "Failed", variant: "destructive" };
    case "step_limit":
    case "cost_cap":
      return { label: "Stopped", variant: "outline" };
  }
}

const TOOL_NAMES: Record<string, string> = {
  search_maps: "Search Google Maps",
  search_jobs: "Search job posts",
  search_projects: "Search Freelancer projects",
  web_search: "Search the web",
  map_site: "Find pages on a website",
  read_page: "Read a web page",
  extract_page: "Read details from a web page",
  find_decision_makers: "Find decision makers",
  find_email: "Find an email",
  verify_email: "Check an email",
  check_site_speed: "Check website speed",
  send_alert: "Request an alert",
  get_profile: "Read your settings",
  get_feedback: "Read your thumbs up and down",
  already_seen: "Skip what was already seen",
  save_opportunity: "Save opportunities",
  save_lead: "Save a lead",
  save_contact: "Save a contact",
  add_do_not_contact: "Add to Do Not Contact",
  save_signal: "Save signals",
  save_score: "Save the score",
};

/** A plain label for a tool. An unknown one becomes readable words. */
export function toolLabel(tool: string | null): string {
  if (tool === null) return "Final answer";
  if (Object.hasOwn(TOOL_NAMES, tool)) return TOOL_NAMES[tool];
  const words = tool.replaceAll("_", " ").trim();
  return words ? words[0].toUpperCase() + words.slice(1) : "Step";
}

// ---------------------------------------------------------------------------
// Short previews. A stored tool result can be thousands of characters.
// ---------------------------------------------------------------------------

const MAX_INPUT_CHARS = 240;
const MAX_RESULT_CHARS = 420;
const MAX_SUMMARY_CHARS = 1_500;
const MAX_VALUE_CHARS = 140;
const MAX_FIELDS = 8;
const MAX_LIST_ITEMS = 3;

type JsonObject = { [key: string]: Json | undefined };

/** The fields that best name a thing in a list, best first. */
const NAME_FIELDS = ["name", "title", "email", "domain", "website", "url"];

function cut(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

function cleanText(text: string, max: number): string {
  // Cut first, so a long page is not scanned as a whole.
  const clean = text
    .slice(0, max * 4)
    .replace(/<\/?untrusted_web_content>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cut(clean, max);
}

function isObject(value: Json | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function listItem(value: Json | undefined): string {
  if (isObject(value)) {
    for (const field of NAME_FIELDS) {
      const name = value[field];
      if (typeof name === "string" && name.trim()) return cleanText(name, 60);
    }
    return "";
  }
  return Array.isArray(value) ? "" : cleanText(String(value ?? ""), 60);
}

function shortValue(value: Json | undefined): string {
  if (value === null || value === undefined || value === "") return "none";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return cleanText(value, MAX_VALUE_CHARS);
  if (Array.isArray(value)) {
    if (value.length === 0) return "none";
    const names = value.slice(0, MAX_LIST_ITEMS).map(listItem).filter(Boolean);
    const count = `${value.length} ${value.length === 1 ? "item" : "items"}`;
    if (names.length === 0) return count;
    const more = value.length > MAX_LIST_ITEMS ? ", …" : "";
    return `${count}: ${names.join(", ")}${more}`;
  }
  const parts = Object.entries(value)
    .filter(([, v]) => v !== null && typeof v !== "object" && v !== "")
    .slice(0, 4)
    .map(
      ([key, v]) => `${key.replaceAll("_", " ")} ${cleanText(String(v), 50)}`,
    );
  return parts.length > 0 ? cut(parts.join(", "), MAX_VALUE_CHARS) : "details";
}

/** A few short lines of plain text, or null when there is nothing to show. */
function preview(value: Json | null, max: number): string | null {
  if (value === null || value === undefined) return null;
  if (!isObject(value)) return shortValue(value);
  const fields = Object.entries(value).filter(([, v]) => v !== undefined);
  if (fields.length === 0) return null;
  const lines = fields
    .slice(0, MAX_FIELDS)
    .map(([key, v]) => `${key.replaceAll("_", " ")}: ${shortValue(v)}`);
  if (fields.length > MAX_FIELDS) lines.push("…");
  return cut(lines.join("\n"), max);
}

export function toStepView(
  step: Pick<
    RunStepRow,
    | "step_no"
    | "tool_name"
    | "tool_input"
    | "tool_result"
    | "status"
    | "error"
    | "duration_ms"
    | "cost_usd"
  >,
): RunStepView {
  return {
    stepNo: step.step_no,
    tool: step.tool_name,
    status: step.status,
    input: preview(step.tool_input, MAX_INPUT_CHARS),
    result: preview(step.tool_result, MAX_RESULT_CHARS),
    error: step.error,
    ms: step.duration_ms,
    costUsd: Number(step.cost_usd),
  };
}

export function toRunView(
  run: RunRow,
  steps: RunStepView[],
  now: number,
): RunView {
  const summary = isObject(run.output ?? undefined)
    ? (run.output as JsonObject).summary
    : null;
  return {
    id: run.id,
    mission: run.mission,
    status: run.status,
    cutOff: isCutOff(run, now),
    startedAt: run.started_at,
    finishedAt: run.finished_at,
    serverNow: new Date(now).toISOString(),
    toolCalls: run.step_count,
    costUsd: Number(run.cost_usd),
    error: run.error,
    summary:
      typeof summary === "string" && summary.trim()
        ? cleanText(summary, MAX_SUMMARY_CHARS)
        : null,
    stats: run.stats ?? null,
    steps,
  };
}
