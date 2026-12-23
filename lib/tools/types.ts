// What every agent tool file in lib/tools/ exports.
import type Anthropic from "@anthropic-ai/sdk";

import type { Mission } from "@/lib/database.types";
import type { GatheredItem } from "@/lib/demand/types";

/** What one run remembers between tool calls. Owned by the agent loop. */
export type RunState = {
  /**
   * Emails checked by verify_email in this run, by lower-case address.
   * save_contact reads the status from here, never from the model.
   */
  verifiedEmails: Map<string, { status: string; subStatus: string }>;
  /** Demand Watch: the items code gathered, by `ref`. Empty in other missions. */
  demandItems: Map<string, GatheredItem>;
  /** Prospect: the businesses save_lead added in this run (merged ones are not counted). */
  newLeadIds: Set<string>;
  /**
   * Sites this run really opened or got back from a search (host names without
   * "www."). A proof link must be on one of them: see isSeen in seen-hosts.ts.
   */
  seenHosts: Set<string>;
};

/** Who and what a tool call belongs to. Set by the agent loop, never by the model. */
export type ToolContext = {
  userId: string;
  runId: string;
  mission: Mission;
  /** The run's checked mission input, e.g. { niche, city, country, limit }. */
  input: unknown;
  state: RunState;
};

export type ScoutTool = {
  /** The definition passed to the model. `input_schema` has additionalProperties: false. */
  definition: Anthropic.Tool;
  /**
   * Validates the input with zod, runs the tool, returns a small clean result.
   * Tools that read or write the database use `ctx.userId` on every query.
   */
  handler: (input: unknown, ctx: ToolContext) => Promise<unknown>;
  /** When present and false, the tool is hidden from every mission (e.g. its key is empty). */
  isAvailable?: () => boolean;
  /**
   * True when the result carries text from the web or an outside service.
   * The agent loop then wraps the whole result as untrusted data.
   */
  untrustedResult?: boolean;
};
