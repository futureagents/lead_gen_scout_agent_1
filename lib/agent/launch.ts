// Starts a mission from a button. The route answers at once with the run id
// and the mission keeps running in the background with after().
//
// Every route that calls this must set: export const maxDuration = 300;
import "server-only";

import { after } from "next/server";

import { startRun, type RunAgentOptions } from "@/lib/agent/runAgent";
import { getCurrentUser } from "@/lib/auth";
import type { Mission } from "@/lib/database.types";
import { createAdminClient } from "@/lib/supabase/admin";

/** What every POST /api/missions/<name> answers. */
export type LaunchResponse =
  { runId: string; alreadyRunning?: boolean } | { error: string };

/** A run still "running" after this long was cut off and does not block a new one. */
const STALE_AFTER_MS = 6 * 60 * 1000;

const answer = (body: LaunchResponse, status: number) =>
  Response.json(body, { status });

type Launch = {
  mission: Mission;
  input: unknown;
  /** Set for Enrich and Assess: one open run per lead. */
  leadId?: string;
  options?: RunAgentOptions;
};

/**
 * Checks the user, builds the mission from the JSON body and starts it.
 * `build` checks the body and returns the launch, or a plain-English error.
 */
export async function handleMissionPost(
  request: Request,
  build: (body: unknown, userId: string) => Promise<Launch | { error: string }>,
): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return answer({ error: "Please log in again." }, 401);

  const body: unknown = await request.json().catch(() => ({}));
  try {
    const launch = await build(body, user.id);
    if ("error" in launch) return answer({ error: launch.error }, 400);

    // A double click opens the run that is already going, not a second one.
    let open = createAdminClient()
      .from("runs")
      .select("id")
      .eq("user_id", user.id)
      .eq("mission", launch.mission)
      .eq("status", "running")
      .gte("started_at", new Date(Date.now() - STALE_AFTER_MS).toISOString());
    if (launch.leadId) open = open.eq("lead_id", launch.leadId);
    const running = await open
      .order("started_at", { ascending: false })
      .limit(1);
    if (running.error) throw new Error("Could not read the open runs.");
    if (running.data[0]) {
      return answer({ runId: running.data[0].id, alreadyRunning: true }, 200);
    }

    const run = await startRun(launch.mission, launch.input, user.id, {
      ...launch.options,
      triggeredBy: "button",
    });
    if (!run.started) {
      return answer(
        { error: run.result.error ?? "The run could not start." },
        400,
      );
    }
    after(run.finish);
    return answer({ runId: run.runId }, 202);
  } catch (error) {
    console.error(
      "Mission start failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return answer(
      { error: "The run could not start. Try again in a moment." },
      500,
    );
  }
}
