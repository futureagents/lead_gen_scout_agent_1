import "server-only";
import { z } from "zod";
import { emailFinder } from "@/lib/integrations/hunter";
import type { ScoutTool } from "./types";

const input = z.object({
  domain: z.string().trim().min(3).max(253),
  first_name: z.string().trim().min(1).max(80),
  last_name: z.string().trim().min(1).max(80),
});

export const definition: ScoutTool["definition"] = {
  name: "find_email",
  description:
    "Find one person's work email with Hunter. Use it when a real person's name (owner, founder, CEO, managing director, director or head) appears on the business's own page, before trying find_decision_makers. Only pass a name you saw; never guess one.",
  input_schema: {
    type: "object",
    properties: {
      domain: {
        type: "string",
        description: "The business's own domain, e.g. example.com",
      },
      first_name: { type: "string", description: "The person's first name" },
      last_name: { type: "string", description: "The person's last name" },
    },
    required: ["domain", "first_name", "last_name"],
    additionalProperties: false,
  },
};

export const handler: ScoutTool["handler"] = async (raw) => {
  const parsed = input.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      "find_email needs a domain, a first_name and a last_name, all non-empty text.",
    );
  }
  const found = await emailFinder({
    domain: parsed.data.domain,
    firstName: parsed.data.first_name,
    lastName: parsed.data.last_name,
  });
  if (!found) return { found: false };
  return {
    found: true,
    email: found.email,
    score: found.score,
    position: found.position,
  };
};

/** The result carries text from outside. The agent loop wraps it as untrusted data. */
export const untrustedResult = true;
