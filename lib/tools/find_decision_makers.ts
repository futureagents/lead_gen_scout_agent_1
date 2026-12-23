import "server-only";
import { z } from "zod";
import { domainSearch, type HunterPerson } from "@/lib/integrations/hunter";
import type { ScoutTool } from "./types";

const input = z.object({ domain: z.string().trim().min(3).max(253) });

export const definition: ScoutTool["definition"] = {
  name: "find_decision_makers",
  description:
    "List up to 2 decision makers (founder, CEO, owner, managing director, director, head) at a business with their work email, using Hunter. Use it when no real person's name was found on the business's own pages, so find_email cannot be used. Costs one Hunter search; call it once per business.",
  input_schema: {
    type: "object",
    properties: {
      domain: {
        type: "string",
        description: "The business's own domain, e.g. example.com",
      },
    },
    required: ["domain"],
    additionalProperties: false,
  },
};

// Lower rank = better. Order from the Enrich rules.
const RANKS: RegExp[] = [
  /\bfounders?\b/,
  /\bco-?\s?founders?\b/,
  /\bceo\b/,
  /\bchief executive\b/,
  /\bowners?\b/,
  /\bmanaging director\b/,
  /\bdirector\b/,
  /\bhead\b/,
];
const LAST_TWO = RANKS.length - 2; // "director" and "head" are the loose ones
const EXCLUDED =
  /\b(creative|art|technical|technology|tech|pr|public relations|hr|human resources|talent|people|recruit\w*|recruiting|recruitment)\b/;
const BAD_LOCAL = /^(careers?|hr|jobs?|recruit\w*|hireme)$/;

function rankOf(position: string | null): number | null {
  if (!position) return null;
  const p = position.toLowerCase();
  const rank = RANKS.findIndex((re) => re.test(p));
  if (rank === -1) return null;
  // Creative/technical/PR/HR titles only get dropped when the match is a
  // loose "director" or "head". A real founder or CEO is kept.
  if (rank >= LAST_TWO && EXCLUDED.test(p)) return null;
  return rank;
}

function isUsable(p: HunterPerson): boolean {
  if (p.type === "generic") return false;
  const local = p.email.split("@")[0]?.toLowerCase() ?? "";
  return !BAD_LOCAL.test(local);
}

export const handler: ScoutTool["handler"] = async (raw) => {
  const parsed = input.safeParse(raw);
  if (!parsed.success) {
    throw new Error("find_decision_makers needs a domain, like example.com.");
  }
  const domain = parsed.data.domain;
  const all = await domainSearch(domain);

  const ranked = all
    .filter(isUsable)
    .map((p) => ({ p, rank: rankOf(p.position) }))
    .filter((x): x is { p: HunterPerson; rank: number } => x.rank !== null)
    .sort(
      (a, b) =>
        a.rank - b.rank || (b.p.confidence ?? 0) - (a.p.confidence ?? 0),
    )
    .slice(0, 2);

  return {
    domain,
    people: ranked.map(({ p }) => {
      const name = [p.firstName, p.lastName].filter(Boolean).join(" ");
      return {
        name: name || null,
        position: p.position,
        email: p.email,
        confidence: p.confidence,
        linkedin_url: p.linkedin,
      };
    }),
    total_found: all.length,
  };
};

/** The result carries text from outside. The agent loop wraps it as untrusted data. */
export const untrustedResult = true;
