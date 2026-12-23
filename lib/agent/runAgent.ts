// The single agent loop. Every mission runs through runAgent().
//
// What the code enforces here, whatever the prompt says:
// - the model is given only the mission's tools, and a call to any other tool is refused
// - the step limit, the mission's cost cap and the user's daily cost cap
// - web content goes back to the model trimmed and wrapped as untrusted data
// - the final reply is one JSON object checked with zod: one retry, then the Review list
// - every step is logged to run_steps, and the run's cost to runs
import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

import {
  getMission,
  loadInstructions,
  type MissionConfig,
} from "@/lib/agent/missions";
import { costOf, hasPrice, promptTokens } from "@/lib/agent/pricing";
import type {
  Json,
  Mission,
  ProfileRow,
  RunStatus,
  RunStepStatus,
  RunTrigger,
} from "@/lib/database.types";
import type { GatheredItem } from "@/lib/demand/types";
import { getAnthropic } from "@/lib/integrations/anthropic";
import { createAdminClient } from "@/lib/supabase/admin";
import { toolsFor } from "@/lib/tools";
import type { RunState, ScoutTool, ToolContext } from "@/lib/tools/types";
import { untrusted } from "@/lib/tools/untrusted";

/** Why a run ended. More exact than the status saved in `runs`. */
export type StopReason =
  | "done"
  | "step_limit"
  | "cost_cap"
  | "daily_cap"
  | "invalid_output"
  | "refused"
  | "time_limit"
  | "failed"
  | "not_started";

export type AgentStep = {
  stepNo: number;
  /** The tool called, or null for the model's final reply. */
  tool: string | null;
  status: RunStepStatus;
  ms: number | null;
  error: string | null;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
};

export type AgentRunResult = {
  /** Null only when the run could not start at all (nothing was logged). */
  runId: string | null;
  mission: string;
  status: RunStatus;
  stopReason: StopReason;
  /** The checked final reply, or null. */
  output: unknown;
  steps: AgentStep[];
  /** Tool calls the model asked for, refused ones included. */
  stepCount: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  error: string | null;
};

export type RunAgentOptions = {
  triggeredBy?: RunTrigger;
  jobId?: string;
  /** Extra parts for the first message, e.g. "Items to judge". Built by code. */
  extraSections?: { title: string; body: string }[];
  /** Demand Watch: the items code gathered, so save_opportunity can copy their facts. */
  demandItems?: GatheredItem[];
  /**
   * Work done by code after the run row exists and before the model starts
   * (for example searching and filtering). It can log its own steps, so they
   * show in the live view. If it throws, the run fails with that message.
   */
  prepare?: (tools: PrepareTools) => Promise<PrepareResult>;
  /**
   * Work done by code after the model stops and before the run is closed.
   * What it returns is saved in runs.stats. If it throws, the run still closes.
   */
  finalize?: (end: FinalizeInput) => Promise<{ stats?: Json } | void>;
};

export type CodeStep = {
  /** Shown as the tool name in the live view, e.g. "search_projects". */
  tool: string;
  input: unknown;
  result: unknown;
  status?: RunStepStatus;
  error?: string | null;
  ms?: number | null;
};

export type PrepareTools = {
  runId: string;
  userId: string;
  profile: ProfileRow;
  /** Logs one step done by code. It does not count toward the step limit. */
  logStep: (step: CodeStep) => Promise<void>;
};

export type PrepareResult = {
  extraSections?: { title: string; body: string }[];
  demandItems?: GatheredItem[];
  /** When set, the model is never called and this is the run's final output. */
  skipModel?: { output: unknown };
};

export type FinalizeInput = {
  runId: string;
  userId: string;
  status: RunStatus;
  stopReason: StopReason;
  output: unknown;
};

/** A run that has its row in `runs`. `finish` does the work and never throws. */
export type StartedRun =
  | { started: true; runId: string; finish: () => Promise<AgentRunResult> }
  | { started: false; result: AgentRunResult };

const MAX_TOKENS = 16_000;
const REQUEST_TIMEOUT_MS = 120_000;
/**
 * No model call starts or runs past this point. The routes that run missions
 * set maxDuration to 300 seconds; the rest is left for the last tool calls
 * (up to 60 seconds) and for closing the run.
 */
const MODEL_TIME_BUDGET_MS = 225_000;
/** One string inside a tool result is cut after this many characters. */
const MAX_STRING_CHARS = 9_000;
const MAX_ARRAY_ITEMS = 60;
/** A whole tool result sent to the model is cut after this many characters. */
const MAX_RESULT_CHARS = 12_000;
const MAX_ERROR_CHARS = 300;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The part of the profile the model may see. No chat IDs or phone numbers. */
function profileForModel(profile: ProfileRow) {
  return {
    services: profile.services,
    target_niches: profile.target_niches,
    target_countries: profile.target_countries,
    demand_keywords: profile.demand_keywords,
    min_budget_usd: Number(profile.min_budget_usd),
    pagespeed_enabled: profile.pagespeed_enabled,
  };
}

function firstMessage(
  profile: ProfileRow,
  input: unknown,
  extra: RunAgentOptions["extraSections"],
): string {
  const parts = [
    `## User profile\n${JSON.stringify(profileForModel(profile), null, 2)}`,
    `## Mission input\n${JSON.stringify(input, null, 2)}`,
    ...(extra ?? []).map((s) => `## ${s.title}\n${s.body}`),
  ];
  return parts.join("\n\n");
}

/** Drops what Postgres and the API refuse: NUL characters and halves of a cut emoji. */
function cleanText(text: string): string {
  return text.replaceAll("\u0000", "").toWellFormed();
}

/** Cuts long strings and long lists so one tool result cannot flood the run. */
function trimValue(value: unknown, depth = 0): unknown {
  if (typeof value === "string") {
    return cleanText(
      value.length > MAX_STRING_CHARS
        ? `${value.slice(0, MAX_STRING_CHARS)}\n[cut: the text was longer]`
        : value,
    );
  }
  if (value === null || typeof value !== "object") return value;
  if (depth > 8) return "[cut: too deep]";
  if (Array.isArray(value)) {
    const items = value
      .slice(0, MAX_ARRAY_ITEMS)
      .map((v) => trimValue(v, depth + 1));
    if (value.length > MAX_ARRAY_ITEMS) {
      items.push(`[cut: ${value.length - MAX_ARRAY_ITEMS} more items]`);
    }
    return items;
  }
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) {
    out[key] = trimValue(v, depth + 1);
  }
  return out;
}

/** The text of a tool result as the model sees it. */
function resultForModel(tool: ScoutTool, trimmed: unknown): string {
  const json = JSON.stringify(trimmed ?? null);
  if (tool.untrustedResult) {
    // The whole result came from outside: wrap it so it reads as data.
    return untrusted(json, MAX_RESULT_CHARS);
  }
  return json.length > MAX_RESULT_CHARS
    ? cleanText(
        `${json.slice(0, MAX_RESULT_CHARS)}\n[cut: the result was longer]`,
      )
    : json;
}

function shortError(error: unknown): string {
  const text = error instanceof Error ? error.message : "Unknown error";
  return text.length > MAX_ERROR_CHARS
    ? `${text.slice(0, MAX_ERROR_CHARS)}…`
    : text;
}

/** A short message for a failed model call. Never repeats the request or the key. */
function anthropicError(error: unknown): string {
  if (error instanceof Anthropic.AuthenticationError) {
    return "Anthropic did not accept the key (401).";
  }
  if (error instanceof Anthropic.RateLimitError) {
    return "Anthropic is rate limiting this key (429). Try again later.";
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return "Could not reach Anthropic, or it took too long to answer.";
  }
  if (error instanceof Anthropic.APIError && error.status) {
    return `Anthropic answered ${error.status}.`;
  }
  return "The model call failed.";
}

/** Pulls the one JSON object out of the model's final text. */
function readJsonObject(
  text: string,
): { ok: true; value: unknown } | { ok: false } {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return { ok: false };
  try {
    const value: unknown = JSON.parse(text.slice(start, end + 1));
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return { ok: false };
    }
    return { ok: true, value };
  } catch {
    return { ok: false };
  }
}

function notStartedResult(mission: string, error: string): AgentRunResult {
  return {
    runId: null,
    mission,
    status: "failed",
    stopReason: "not_started",
    output: null,
    steps: [],
    stepCount: 0,
    inputTokens: 0,
    outputTokens: 0,
    costUsd: 0,
    error,
  };
}

/** The running totals of one run. Kept outside the loop so a crash still saves them. */
type Totals = {
  steps: AgentStep[];
  rowNo: number;
  stepCount: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
};

type Outcome = {
  status: RunStatus;
  stopReason: StopReason;
  output: unknown;
  error: string | null;
};

type StepLog = {
  tool: string | null;
  input: unknown;
  result: unknown;
  status: RunStepStatus;
  error: string | null;
  ms: number | null;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
};

/**
 * Runs one mission for one user and returns what happened.
 * It does not throw for a normal failure: the result says why the run ended.
 */
export async function runAgent(
  missionName: string,
  input: unknown,
  userId: string,
  options: RunAgentOptions = {},
): Promise<AgentRunResult> {
  const run = await startRun(missionName, input, userId, options);
  return run.started ? run.finish() : run.result;
}

/**
 * Checks the mission can run and creates its row in `runs`, then hands back
 * the run id at once. Call `finish()` to do the work, for example inside
 * after() from next/server so the page gets the run id first.
 */
export async function startRun(
  missionName: string,
  input: unknown,
  userId: string,
  options: RunAgentOptions = {},
): Promise<StartedRun> {
  const startedAt = Date.now();
  const notStarted = (mission: string, error: string): StartedRun => ({
    started: false,
    result: notStartedResult(mission, error),
  });

  const config = getMission(missionName);
  if (!config) {
    return notStarted(
      missionName,
      `The mission "${missionName}" is not built yet.`,
    );
  }
  const parsedInput = config.inputSchema.safeParse(input);
  if (!parsedInput.success) {
    return notStarted(missionName, "The mission input is not valid.");
  }
  if (!hasPrice(config.model)) {
    return notStarted(
      missionName,
      `No price is set for ${config.model} in lib/agent/pricing.ts, so the mission does not run.`,
    );
  }

  let db: ReturnType<typeof createAdminClient>;
  let system: string;
  let profile: ProfileRow;
  let spentToday: number;
  try {
    db = createAdminClient();
    system = await loadInstructions(config.name);

    const profileQuery = await db
      .from("profiles")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();
    if (profileQuery.error) throw new Error("Could not read the profile.");
    if (!profileQuery.data) {
      return notStarted(missionName, "This user has no profile yet.");
    }
    profile = profileQuery.data;

    // Today's spend, from midnight UTC, across all of this user's runs.
    const midnight = new Date();
    midnight.setUTCHours(0, 0, 0, 0);
    const spendQuery = await db
      .from("runs")
      .select("cost_usd")
      .eq("user_id", userId)
      .gte("started_at", midnight.toISOString());
    if (spendQuery.error) throw new Error("Could not read today's spend.");
    spentToday = spendQuery.data.reduce(
      (sum, row) => sum + Number(row.cost_usd),
      0,
    );
  } catch (error) {
    return notStarted(missionName, shortError(error));
  }

  const mission: Mission = config.name;
  const dailyCap = Number(profile.daily_cost_cap_usd);
  const inputJson = parsedInput.data as Json;
  const leadId =
    inputJson &&
    typeof inputJson === "object" &&
    !Array.isArray(inputJson) &&
    typeof inputJson.lead_id === "string" &&
    UUID_RE.test(inputJson.lead_id)
      ? inputJson.lead_id
      : null;

  const runInsert = await db
    .from("runs")
    .insert({
      user_id: userId,
      mission,
      triggered_by: options.triggeredBy ?? "button",
      status: "running",
      job_id: options.jobId ?? null,
      lead_id: leadId,
      model: config.model,
      input: inputJson,
    })
    .select("id")
    .single();
  if (runInsert.error || !runInsert.data) {
    return notStarted(missionName, "Could not start the run log.");
  }
  const runId = runInsert.data.id;

  const totals: Totals = {
    steps: [],
    rowNo: 0,
    stepCount: 0,
    inputTokens: 0,
    outputTokens: 0,
    costUsd: 0,
  };

  /** Writes rows to run_steps. A step that cannot be logged ends the run. */
  async function writeSteps(logs: StepLog[]): Promise<void> {
    if (logs.length === 0) return;
    const rows = logs.map((log) => {
      totals.rowNo += 1;
      totals.steps.push({
        stepNo: totals.rowNo,
        tool: log.tool,
        status: log.status,
        ms: log.ms,
        error: log.error,
        inputTokens: log.inputTokens,
        outputTokens: log.outputTokens,
        costUsd: log.costUsd,
      });
      return {
        user_id: userId,
        run_id: runId,
        step_no: totals.rowNo,
        tool_name: log.tool,
        tool_input: (log.input ?? null) as Json,
        tool_result: (log.result ?? null) as Json,
        status: log.status,
        error: log.error,
        input_tokens: log.inputTokens,
        output_tokens: log.outputTokens,
        cost_usd: log.costUsd,
        duration_ms: log.ms,
      };
    });
    const { error } = await db.from("run_steps").insert(rows);
    if (error) throw new Error("Could not write the step log.");
    // Keep the run's cost current, so the daily cap still counts a run that
    // is in progress or was cut off. The final update writes it again.
    await db
      .from("runs")
      .update({
        step_count: totals.stepCount,
        input_tokens: totals.inputTokens,
        output_tokens: totals.outputTokens,
        cost_usd: totals.costUsd,
      })
      .eq("id", runId)
      .eq("user_id", userId);
  }

  // One write after the other, so the live view never sees step 3 before step 2.
  let lastWrite: Promise<void> = Promise.resolve();
  function logSteps(logs: StepLog[]): Promise<void> {
    const mine = lastWrite.then(() => writeSteps(logs));
    lastWrite = mine.catch(() => undefined);
    return mine;
  }

  const finish = async (): Promise<AgentRunResult> => {
    let outcome: Outcome;
    try {
      // Checked before any work, so searches do not spend credits either.
      const overDailyCap = spentToday >= dailyCap;
      const prepared: PrepareResult =
        options.prepare && !overDailyCap
          ? await options.prepare({
              runId,
              userId,
              profile,
              logStep: (step) =>
                logSteps([
                  {
                    tool: step.tool,
                    input: trimValue(step.input),
                    result: trimValue(step.result),
                    status: step.status ?? "ok",
                    error: step.error ?? null,
                    ms: step.ms ?? null,
                    inputTokens: 0,
                    outputTokens: 0,
                    costUsd: 0,
                  },
                ]),
            })
          : {};
      outcome = prepared.skipModel
        ? {
            status: "done",
            stopReason: "done",
            output: prepared.skipModel.output,
            error: null,
          }
        : await loop({
            config,
            system,
            input: parsedInput.data,
            startedAt,
            first: firstMessage(profile, parsedInput.data, [
              ...(options.extraSections ?? []),
              ...(prepared.extraSections ?? []),
            ]),
            userId,
            runId,
            leadId,
            spentToday,
            dailyCap,
            totals,
            logSteps,
            demandItems: prepared.demandItems ?? options.demandItems ?? [],
            db,
          });
    } catch (error) {
      outcome = {
        status: "failed",
        stopReason: "failed",
        output: null,
        error: shortError(error),
      };
    }

    let stats: Json | undefined;
    if (options.finalize) {
      try {
        const end = await options.finalize({
          runId,
          userId,
          status: outcome.status,
          stopReason: outcome.stopReason,
          output: outcome.output,
        });
        stats = end?.stats;
      } catch (error) {
        console.error(`Run ${runId}: finalize failed:`, shortError(error));
        outcome.error ??= "The run finished, but its last step failed.";
      }
    }

    // Close the run whatever happened above.
    const closed = await db
      .from("runs")
      .update({
        status: outcome.status,
        output: (outcome.output ?? null) as Json,
        ...(stats !== undefined ? { stats } : {}),
        step_count: totals.stepCount,
        input_tokens: totals.inputTokens,
        output_tokens: totals.outputTokens,
        cost_usd: totals.costUsd,
        error: outcome.error,
        finished_at: new Date().toISOString(),
      })
      .eq("id", runId)
      .eq("user_id", userId);

    return {
      runId,
      mission,
      status: outcome.status,
      stopReason: outcome.stopReason,
      output: outcome.output,
      steps: totals.steps,
      stepCount: totals.stepCount,
      inputTokens: totals.inputTokens,
      outputTokens: totals.outputTokens,
      costUsd: totals.costUsd,
      error:
        outcome.error ??
        (closed.error
          ? "The run finished but its log could not be saved."
          : null),
    };
  };

  return { started: true, runId, finish };
}

type LoopArgs = {
  /** The checked mission input. */
  input: unknown;
  startedAt: number;
  config: MissionConfig;
  system: string;
  first: string;
  userId: string;
  runId: string;
  leadId: string | null;
  spentToday: number;
  dailyCap: number;
  totals: Totals;
  logSteps: (logs: StepLog[]) => Promise<void>;
  demandItems: GatheredItem[];
  db: ReturnType<typeof createAdminClient>;
};

async function loop(args: LoopArgs): Promise<Outcome> {
  const { config, totals, logSteps } = args;

  // Only this mission's tools, in the registry's fixed order.
  const tools = toolsFor(config.tools);
  const byName = new Map(tools.map((tool) => [tool.definition.name, tool]));
  const definitions = tools.map((tool) => tool.definition);

  const state: RunState = {
    verifiedEmails: new Map(),
    demandItems: new Map(args.demandItems.map((item) => [item.ref, item])),
    newLeadIds: new Set(),
    seenHosts: new Set(),
  };
  const ctx: ToolContext = {
    userId: args.userId,
    runId: args.runId,
    mission: config.name,
    input: args.input,
    state,
  };

  const messages: Anthropic.MessageParam[] = [
    { role: "user", content: args.first },
  ];
  const callsPerTool = new Map<string, number>();
  let overStepLimit = false;
  let toldLimit = false;
  let retried = false;

  while (true) {
    // The caps are checked before every model call, so a run stops spending
    // as soon as one is reached.
    if (args.spentToday + totals.costUsd >= args.dailyCap) {
      return {
        status: "cost_cap",
        stopReason: "daily_cap",
        output: null,
        error: `Daily cost cap reached ($${args.dailyCap.toFixed(2)}). Work waits for tomorrow.`,
      };
    }
    if (totals.costUsd >= config.costCapUsd) {
      return {
        status: "cost_cap",
        stopReason: "cost_cap",
        output: null,
        error: `Mission cost cap reached ($${config.costCapUsd.toFixed(2)}).`,
      };
    }

    const timeLeft = args.startedAt + MODEL_TIME_BUDGET_MS - Date.now();
    if (timeLeft < 5_000) {
      return {
        status: "failed",
        stopReason: "time_limit",
        output: null,
        error: "Stopped: the run took too long. What it saved so far is kept.",
      };
    }

    let response: Anthropic.Message;
    try {
      response = await getAnthropic().messages.create(
        {
          model: config.model,
          max_tokens: MAX_TOKENS,
          system: args.system,
          messages,
          ...(definitions.length > 0 ? { tools: definitions } : {}),
          output_config: { effort: config.effort },
          // Caches the growing conversation so each step re-reads it cheaply.
          cache_control: { type: "ephemeral" },
        },
        {
          timeout: Math.min(REQUEST_TIMEOUT_MS, timeLeft),
          // A retry gets the full timeout again, so only retry with time to spare.
          maxRetries: timeLeft > REQUEST_TIMEOUT_MS * 1.5 ? 1 : 0,
        },
      );
    } catch (error) {
      return {
        status: "failed",
        stopReason: "failed",
        output: null,
        error: anthropicError(error),
      };
    }

    const callInput = promptTokens(response.usage);
    const callOutput = response.usage.output_tokens;
    const callCost = costOf(config.model, response.usage) ?? 0;
    totals.inputTokens += callInput;
    totals.outputTokens += callOutput;
    totals.costUsd += callCost;

    // Keep the whole reply (thinking and tool calls too), not only its text.
    messages.push({ role: "assistant", content: response.content });

    if (response.stop_reason === "tool_use") {
      const calls = response.content.filter(
        (block): block is Anthropic.ToolUseBlock => block.type === "tool_use",
      );

      // Decide each call in order, then run the allowed ones at the same time.
      const decided = calls.map((call) => {
        totals.stepCount += 1;
        const tool = byName.get(call.name);
        if (!tool) {
          return {
            call,
            tool: undefined,
            refusal: `Refused: ${call.name} is not a tool this mission may use.`,
          };
        }
        if (totals.stepCount > config.stepLimit) {
          overStepLimit = true;
          return {
            call,
            tool,
            refusal: `Refused: the step limit of ${config.stepLimit} tool calls is used up.`,
          };
        }
        const used = (callsPerTool.get(call.name) ?? 0) + 1;
        callsPerTool.set(call.name, used);
        const limit = config.toolLimits?.[call.name];
        if (limit !== undefined && used > limit) {
          return {
            call,
            tool,
            refusal: `Refused: ${call.name} may be called at most ${limit} time(s) in this run.`,
          };
        }
        return { call, tool, refusal: null };
      });

      const done = await Promise.all(
        decided.map(async ({ call, tool, refusal }) => {
          if (refusal || !tool) {
            return {
              call,
              text: refusal ?? "Refused.",
              isError: true,
              log: {
                status: "refused" as const,
                result: null,
                error: refusal,
                ms: null,
              },
            };
          }
          const started = Date.now();
          try {
            const trimmed = trimValue(await tool.handler(call.input, ctx));
            return {
              call,
              text: resultForModel(tool, trimmed),
              isError: false,
              log: {
                status: "ok" as const,
                result: trimmed,
                error: null,
                ms: Date.now() - started,
              },
            };
          } catch (error) {
            const message = shortError(error);
            return {
              call,
              text: `Error: ${message}`,
              isError: true,
              log: {
                status: "error" as const,
                result: null,
                error: message,
                ms: Date.now() - started,
              },
            };
          }
        }),
      );

      // The model call's tokens and cost go on the first step of the turn.
      await logSteps(
        done.map((d, i) => ({
          tool: d.call.name,
          input: trimValue(d.call.input),
          result: d.log.result,
          status: d.log.status,
          error: d.log.error,
          ms: d.log.ms,
          inputTokens: i === 0 ? callInput : 0,
          outputTokens: i === 0 ? callOutput : 0,
          costUsd: i === 0 ? callCost : 0,
        })),
      );

      // Every tool call gets its result, all in ONE user message.
      const content: Anthropic.ContentBlockParam[] = done.map((d) => ({
        type: "tool_result",
        tool_use_id: d.call.id,
        content: d.text,
        ...(d.isError ? { is_error: true } : {}),
      }));
      const alreadyTold = toldLimit;
      if (totals.stepCount >= config.stepLimit) {
        toldLimit = true;
        content.push({
          type: "text",
          text: `You have used all ${config.stepLimit} tool calls. Any further tool call is refused. Give your final JSON reply now.`,
        });
      }
      messages.push({ role: "user", content });

      // Asked for tools again after being told the limit is used up: stop.
      if (alreadyTold) {
        return {
          status: "step_limit",
          stopReason: "step_limit",
          output: null,
          error: `Stopped at the step limit of ${config.stepLimit} tool calls.`,
        };
      }
      continue;
    }

    const finalStep = {
      tool: null,
      input: null,
      ms: null,
      inputTokens: callInput,
      outputTokens: callOutput,
      costUsd: callCost,
    };

    if (response.stop_reason === "refusal") {
      const error = "The model declined this request.";
      await logSteps([{ ...finalStep, result: null, status: "error", error }]);
      return { status: "failed", stopReason: "refused", output: null, error };
    }
    if (response.stop_reason !== "end_turn") {
      const error = `The model stopped early (${response.stop_reason ?? "unknown"}).`;
      await logSteps([{ ...finalStep, result: null, status: "error", error }]);
      return { status: "failed", stopReason: "failed", output: null, error };
    }

    // The final reply: one JSON object that matches the mission's schema.
    const text = response.content
      .filter((block): block is Anthropic.TextBlock => block.type === "text")
      .map((block) => block.text)
      .join("\n")
      .trim();
    const json = readJsonObject(text);
    const checked = json.ok ? config.outputSchema.safeParse(json.value) : null;

    if (checked?.success) {
      await logSteps([
        { ...finalStep, result: checked.data, status: "ok", error: null },
      ]);
      return overStepLimit
        ? {
            status: "step_limit",
            stopReason: "step_limit",
            output: checked.data,
            error: `Stopped at the step limit of ${config.stepLimit} tool calls.`,
          }
        : {
            status: "done",
            stopReason: "done",
            output: checked.data,
            error: null,
          };
    }

    const problem = checked
      ? z.prettifyError(checked.error).slice(0, 1_000)
      : "The reply was not one JSON object.";
    await logSteps([
      {
        ...finalStep,
        result: { text: cleanText(text.slice(0, 2_000)) },
        status: "error",
        error: problem.slice(0, MAX_ERROR_CHARS),
      },
    ]);

    if (!retried) {
      retried = true;
      messages.push({
        role: "user",
        content: `Your final reply did not pass the check:\n${problem}\n\nReply again with only the JSON object described in your instructions. No other text.`,
      });
      continue;
    }

    // Second failure: the item goes to the Review list.
    const review = await args.db.from("review_items").insert({
      user_id: args.userId,
      kind: "invalid_output",
      mission: config.name,
      run_id: args.runId,
      lead_id: args.leadId,
      reason: problem.slice(0, 500),
      payload: { text: cleanText(text.slice(0, 4_000)) },
    });
    return {
      status: "failed",
      stopReason: "invalid_output",
      output: null,
      error: review.error
        ? "The final reply failed its check twice, and it could not be added to the Review list."
        : "The final reply failed its check twice. It is on the Review list.",
    };
  }
}
