// The one way an alert is made. RECORD-ONLY for now: it checks the rules and
// saves a row in `alerts` with status "would_send". Nothing is sent.
//
// Code decides, never the model (CLAUDE.md, Alert Rules):
// - the score is read from the database, not from the model
// - the score is at or above the user's threshold
// - one alert per item
// - the user's daily alert cap (days start at midnight UTC)
import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

export type AlertItem =
  { kind: "lead"; id: string } | { kind: "opportunity"; id: string };

export type AlertDecision =
  | { recorded: true; alertId: string; score: number }
  | { recorded: false; reason: string };

// Alerts for one user are checked one after the other. Tool calls in one reply
// run at the same time, and could otherwise all pass the daily cap together.
const queues = new Map<string, Promise<unknown>>();

export function sendAlert(
  userId: string,
  item: AlertItem,
  reason: string,
): Promise<AlertDecision> {
  const before = queues.get(userId) ?? Promise.resolve();
  const mine = before
    .catch(() => undefined)
    .then(() => decide(userId, item, reason));
  const settled = mine.catch(() => undefined);
  queues.set(userId, settled);
  void settled.then(() => {
    if (queues.get(userId) === settled) queues.delete(userId);
  });
  return mine;
}

const no = (reason: string): AlertDecision => ({ recorded: false, reason });

async function readScore(
  userId: string,
  item: AlertItem,
): Promise<{ score: number } | { refused: string }> {
  const db = createAdminClient();
  if (item.kind === "opportunity") {
    const found = await db
      .from("opportunities")
      .select("score_total, verdict")
      .eq("user_id", userId)
      .eq("id", item.id)
      .maybeSingle();
    if (found.error) throw new Error("Could not read the opportunity.");
    if (!found.data) return { refused: "No such opportunity for this user." };
    if (found.data.verdict !== "match") {
      return { refused: "Only matches can alert." };
    }
    return { score: found.data.score_total };
  }

  const [lead, score] = await Promise.all([
    db
      .from("leads")
      .select("do_not_contact_at")
      .eq("user_id", userId)
      .eq("id", item.id)
      .maybeSingle(),
    db
      .from("scores")
      .select("total")
      .eq("user_id", userId)
      .eq("lead_id", item.id)
      .maybeSingle(),
  ]);
  if (lead.error || score.error) throw new Error("Could not read the lead.");
  if (!lead.data) return { refused: "No such lead for this user." };
  if (lead.data.do_not_contact_at) {
    return { refused: "This lead is marked Do not contact." };
  }
  if (!score.data) return { refused: "This lead has no score yet." };
  return { score: score.data.total };
}

async function decide(
  userId: string,
  item: AlertItem,
  reason: string,
): Promise<AlertDecision> {
  const db = createAdminClient();
  const column = item.kind === "lead" ? "lead_id" : "opportunity_id";

  const profile = await db
    .from("profiles")
    .select("alert_threshold, daily_alert_cap")
    .eq("user_id", userId)
    .maybeSingle();
  if (profile.error || !profile.data) {
    throw new Error("Could not read the alert settings.");
  }

  const scored = await readScore(userId, item);
  if ("refused" in scored) return no(scored.refused);
  const { score } = scored;
  const { alert_threshold: threshold, daily_alert_cap: cap } = profile.data;
  if (score < threshold) {
    return no(`The score ${score} is under the user's alert score.`);
  }

  const earlier = await db
    .from("alerts")
    .select("id")
    .eq("user_id", userId)
    .eq(column, item.id)
    .in("status", ["would_send", "sent"])
    .limit(1);
  if (earlier.error) throw new Error("Could not read earlier alerts.");
  if (earlier.data.length > 0) return no("This item already has an alert.");

  const midnight = new Date();
  midnight.setUTCHours(0, 0, 0, 0);
  const today = await db
    .from("alerts")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .in("status", ["would_send", "sent"])
    .gte("created_at", midnight.toISOString());
  if (today.error) throw new Error("Could not count today's alerts.");
  if ((today.count ?? 0) >= cap) {
    return no("The user's daily alert limit is reached.");
  }

  const saved = await db
    .from("alerts")
    .insert({
      user_id: userId,
      lead_id: item.kind === "lead" ? item.id : null,
      opportunity_id: item.kind === "opportunity" ? item.id : null,
      channel: null,
      status: "would_send",
      score,
      reason: reason.slice(0, 500),
    })
    .select("id")
    .single();
  if (saved.error) {
    // 23505: another run recorded this item a moment ago.
    if (saved.error.code === "23505") {
      return no("This item already has an alert.");
    }
    throw new Error("Could not record the alert.");
  }
  return { recorded: true, alertId: saved.data.id, score };
}
