"use server";

import { z } from "zod";

import { getCurrentUser } from "@/lib/auth";
import { runHealthChecks } from "@/lib/health";
import type { HealthResult } from "@/lib/health-types";
import { sendTestAlert } from "@/lib/notify/test-alerts";

async function assertSignedIn(): Promise<void> {
  const user = await getCurrentUser();
  if (!user) throw new Error("Please log in again.");
}

/** Runs the free checks. Sends nothing. */
export async function runChecksAction(): Promise<HealthResult[]> {
  await assertSignedIn();
  return runHealthChecks();
}

const channelSchema = z.enum(["email", "telegram", "whatsapp"]);

/** Sends ONE real test alert. Called only by its own button. */
export async function sendTestAlertAction(
  channel: unknown,
): Promise<HealthResult> {
  await assertSignedIn();
  return sendTestAlert(channelSchema.parse(channel));
}
