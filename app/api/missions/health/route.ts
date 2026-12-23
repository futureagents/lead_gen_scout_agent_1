// POST /api/missions/health: the "Test the agent loop" button on API Health.
// One real Claude call and one ZeroBounce check on TEST_EMAIL_TO. It saves
// nothing but its own run log.
import { handleMissionPost } from "@/lib/agent/launch";
import { optionalEnv } from "@/lib/env.server";

export const maxDuration = 300;

const NEEDED = [
  "ANTHROPIC_API_KEY",
  "ZEROBOUNCE_API_KEY",
  "TEST_EMAIL_TO",
] as const;

export async function POST(request: Request) {
  // The address comes from the server's settings, never from the request.
  return handleMissionPost(request, async () => {
    const missing = NEEDED.find((name) => !optionalEnv(name));
    if (missing) return { error: `Off: ${missing} is not set` };
    return {
      mission: "health",
      input: { email: optionalEnv("TEST_EMAIL_TO") },
    };
  });
}
