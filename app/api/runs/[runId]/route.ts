// GET /api/runs/<id>: one run and its steps, for the live view.
// The browser asks every 2 seconds, so ?after=<step number> returns only the
// steps it does not have yet, and tool inputs and results are shortened.
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth";
import { toRunView, toStepView, type RunView } from "@/lib/run-view";
import { createClient } from "@/lib/supabase/server";

const answer = (body: RunView | { error: string }, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });

const afterSchema = z.coerce.number().int().min(0).catch(0);

export async function GET(
  request: Request,
  { params }: { params: Promise<{ runId: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return answer({ error: "Please log in again." }, 401);

  const runId = z.uuid().safeParse((await params).runId);
  if (!runId.success) return answer({ error: "This run was not found." }, 404);
  const after = afterSchema.parse(
    new URL(request.url).searchParams.get("after") ?? 0,
  );

  // The user's own login: Row Level Security hides other people's runs.
  const supabase = await createClient();
  const run = await supabase
    .from("runs")
    .select("*")
    .eq("id", runId.data)
    .eq("user_id", user.id)
    .maybeSingle();
  if (run.error) return answer({ error: "The run could not be loaded." }, 500);
  if (!run.data) return answer({ error: "This run was not found." }, 404);

  // Read after the run, so a run that has ended always comes with all its steps.
  const steps = await supabase
    .from("run_steps")
    .select(
      "step_no, tool_name, tool_input, tool_result, status, error, duration_ms, cost_usd",
    )
    .eq("run_id", runId.data)
    .eq("user_id", user.id)
    .gt("step_no", after)
    .order("step_no", { ascending: true });
  if (steps.error) {
    return answer({ error: "The run's steps could not be loaded." }, 500);
  }

  return answer(toRunView(run.data, steps.data.map(toStepView), Date.now()));
}
