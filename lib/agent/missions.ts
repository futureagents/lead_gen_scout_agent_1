// Every mission's settings: which tools it may call, how many steps it gets,
// what it may cost, and the shape of its input and its final JSON reply.
// The agent loop (runAgent.ts) enforces all of these in code.
import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";

import { z } from "zod";

import type { Mission } from "@/lib/database.types";

export type MissionConfig = {
  name: Mission;
  model: string;
  /** Thinking depth. "low" for every mission until a test shows one needs more. */
  effort: "low" | "medium" | "high";
  /** The only tools this mission may call. Any other call is refused. */
  tools: readonly string[];
  /** The most tool calls in one run. */
  stepLimit: number;
  /** The most one run may cost, in US dollars. */
  costCapUsd: number;
  /** The most calls to one tool in one run, e.g. 2 email checks per lead. */
  toolLimits?: Readonly<Record<string, number>>;
  inputSchema: z.ZodType;
  /** The final reply must be one JSON object that matches this. */
  outputSchema: z.ZodType;
};

const MODEL = "claude-haiku-5-5";

const count = z.number().int().min(0);
const leadInput = z.object({ lead_id: z.uuid() });

// Step limits and cost caps are fixed in CLAUDE.md.
const MISSIONS: Partial<Record<Mission, MissionConfig>> = {
  demand_watch: {
    name: "demand_watch",
    model: MODEL,
    effort: "low",
    // Freelancer and Reddit are searched by code (lib/demand/gather.ts).
    tools: ["get_profile", "get_feedback", "save_opportunity", "send_alert"],
    stepLimit: 12,
    costCapUsd: 0.05,
    inputSchema: z.object({}),
    outputSchema: z.object({
      saved: count,
      rejected_not_a_buyer: count,
      rejected_off_topic: count,
      alerts_requested: count,
      summary: z.string(),
    }),
  },
  prospect: {
    name: "prospect",
    model: MODEL,
    effort: "low",
    tools: [
      "get_profile",
      "web_search",
      "read_page",
      "already_seen",
      "save_lead",
    ],
    stepLimit: 25,
    costCapUsd: 0.3,
    inputSchema: z.object({
      niche: z.string().trim().min(2).max(120),
      city: z.string().trim().min(2).max(120),
      country: z
        .string()
        .trim()
        .regex(/^[A-Za-z]{2}$/)
        .transform((code) => code.toUpperCase()),
      limit: z.number().int().min(1).max(10),
    }),
    outputSchema: z.object({
      saved: count,
      merged: count,
      skipped: count,
      summary: z.string(),
    }),
  },
  enrich: {
    name: "enrich",
    model: MODEL,
    effort: "low",
    tools: [
      "map_site",
      "read_page",
      "find_decision_makers",
      "find_email",
      "verify_email",
      "save_contact",
    ],
    stepLimit: 8,
    costCapUsd: 0.1,
    toolLimits: { verify_email: 2, find_decision_makers: 1 },
    inputSchema: leadInput,
    outputSchema: z.object({
      lead_id: z.string(),
      contacts_saved: count,
      do_not_contact_added: count,
      summary: z.string(),
    }),
  },
  assess: {
    name: "assess",
    model: MODEL,
    effort: "low",
    tools: [
      "get_profile",
      "get_feedback",
      "read_page",
      "web_search",
      "check_site_speed",
      "save_signal",
      "save_score",
      "send_alert",
    ],
    stepLimit: 6,
    costCapUsd: 0.05,
    toolLimits: { web_search: 1, check_site_speed: 1, send_alert: 1 },
    inputSchema: leadInput,
    outputSchema: z.object({
      lead_id: z.string(),
      signals_saved: count,
      score_total: z.number().int().min(0).max(100).nullable(),
      band: z.enum(["hot", "warm", "cold"]).nullable(),
      needs_review: z.boolean(),
      next_best_step: z.string().nullable(),
      summary: z.string(),
    }),
  },
  // A tiny mission that only tests the loop: one email check, nothing saved.
  health: {
    name: "health",
    model: MODEL,
    effort: "low",
    tools: ["verify_email"],
    stepLimit: 2,
    costCapUsd: 0.02,
    toolLimits: { verify_email: 1 },
    inputSchema: z.object({ email: z.string().trim().min(3).max(254) }),
    outputSchema: z.object({
      email: z.string(),
      status: z.string(),
      usable: z.boolean(),
      summary: z.string(),
    }),
  },
};

/** The mission's settings, or undefined when the mission is not built yet. */
export function getMission(name: string): MissionConfig | undefined {
  return Object.hasOwn(MISSIONS, name) ? MISSIONS[name as Mission] : undefined;
}

const instructions = new Map<string, string>();

/** Reads lib/agent/missions/<name>.md. The text is kept in memory after the first read. */
export async function loadInstructions(name: Mission): Promise<string> {
  const cached = instructions.get(name);
  if (cached) return cached;
  const file = path.join(
    process.cwd(),
    "lib",
    "agent",
    "missions",
    `${name}.md`,
  );
  const text = (await readFile(file, "utf8")).trim();
  if (!text) throw new Error(`The instructions for ${name} are empty.`);
  instructions.set(name, text);
  return text;
}
