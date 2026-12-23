// The registry of agent tools. The order here is the order tools are passed
// to the model, and it is fixed: never sort or reorder it at run time.
import "server-only";

import * as addDoNotContact from "./add_do_not_contact";
import * as alreadySeen from "./already_seen";
import * as checkSiteSpeed from "./check_site_speed";
import * as extractPage from "./extract_page";
import * as findDecisionMakers from "./find_decision_makers";
import * as findEmail from "./find_email";
import * as getFeedback from "./get_feedback";
import * as getProfile from "./get_profile";
import * as mapSite from "./map_site";
import * as readPage from "./read_page";
import * as saveContact from "./save_contact";
import * as saveLead from "./save_lead";
import * as saveOpportunity from "./save_opportunity";
import * as saveScore from "./save_score";
import * as saveSignal from "./save_signal";
import * as searchMaps from "./search_maps";
import * as sendAlert from "./send_alert";
import type { ScoutTool } from "./types";
import * as verifyEmail from "./verify_email";
import * as webSearch from "./web_search";

const ALL_TOOLS: ScoutTool[] = [
  searchMaps,
  webSearch,
  mapSite,
  readPage,
  extractPage,
  findDecisionMakers,
  findEmail,
  verifyEmail,
  checkSiteSpeed,
  // Scout's own database tools. Each one filters by the run's user.
  getProfile,
  getFeedback,
  alreadySeen,
  saveOpportunity,
  saveLead,
  saveContact,
  addDoNotContact,
  saveSignal,
  saveScore,
  // A request only: code checks the rules and records it. Nothing is sent.
  sendAlert,
];

export type ToolName = string;

/** True when the tool can run now (for example, its key is set). */
function isAvailable(tool: ScoutTool): boolean {
  return tool.isAvailable ? tool.isAvailable() : true;
}

/** Every tool that can run now, in the fixed order. */
export function availableTools(): ScoutTool[] {
  return ALL_TOOLS.filter(isAvailable);
}

/**
 * The tools a mission may use: the names on its list, in the registry's fixed
 * order, minus any tool that is switched off. search_maps is left out when
 * SERPAPI_API_KEY is empty, so the model never sees it.
 */
export function toolsFor(names: readonly ToolName[]): ScoutTool[] {
  const wanted = new Set(names);
  return availableTools().filter((tool) => wanted.has(tool.definition.name));
}

/** One tool by name, or undefined when it does not exist or is switched off. */
export function getTool(name: ToolName): ScoutTool | undefined {
  return availableTools().find((tool) => tool.definition.name === name);
}
