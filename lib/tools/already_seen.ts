// Agent tool: tells the model which websites, links or ids Scout already has,
// so it does not read or save the same thing twice.
import "server-only";

import { z } from "zod";

import { findDoNotContact, isListingSite, rootDomain } from "@/lib/leads";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ScoutTool } from "@/lib/tools/types";

const input = z.object({
  source: z.enum(["domain", "url", "id"]),
  values: z.array(z.string().trim().min(1).max(1000)).min(1).max(100),
});

export const definition: ScoutTool["definition"] = {
  name: "already_seen",
  description:
    'Check which items Scout already has, before reading or saving them. Call it ONCE with all your candidates. Use source "domain" with each business website to skip businesses that are already saved or on Do Not Contact. Use "url" or "id" for posts and projects. Keep only what is returned under `new`: `seen` is already saved or on Do Not Contact, and `directories` are listing or social sites, not the own website of a business.',
  input_schema: {
    type: "object",
    properties: {
      source: {
        type: "string",
        enum: ["domain", "url", "id"],
        description:
          '"domain" for business websites, "url" for page links, "id" for a project or post id.',
      },
      values: {
        type: "array",
        items: { type: "string" },
        description: "Up to 100 websites, links or ids to check.",
      },
    },
    required: ["source", "values"],
    additionalProperties: false,
  },
};

export const handler: ScoutTool["handler"] = async (raw, ctx) => {
  const parsed = input.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      'already_seen needs `source` ("domain", "url" or "id") and `values`, a list of 1 to 100 texts.',
    );
  }
  const { source, values } = parsed.data;
  const db = createAdminClient();
  const known = new Set<string>();

  if (source === "domain") {
    const directories = values.filter(isListingSite);
    const sites = values.filter((v) => !isListingSite(v));
    const domainOf = new Map(sites.map((v) => [v, rootDomain(v)]));
    const domains = [
      ...new Set([...domainOf.values()].filter((d): d is string => d !== null)),
    ];
    if (domains.length > 0) {
      const leads = await db
        .from("leads")
        .select("domain")
        .eq("user_id", ctx.userId)
        .in("domain", domains);
      if (leads.error) throw new Error("Could not read the saved businesses.");
      for (const row of leads.data) known.add(row.domain);
      const listed = await findDoNotContact(ctx.userId, { domains });
      for (const domain of listed.domains) known.add(domain);
    }
    // Two pages of one site are one business: only the first is new.
    const fresh = new Map<string, string>();
    const seen: string[] = [];
    for (const [value, domain] of domainOf) {
      if (!domain) continue;
      if (known.has(domain)) seen.push(value);
      else if (!fresh.has(domain)) fresh.set(domain, value);
    }
    return {
      seen,
      new: [...fresh.values()],
      directories,
      not_a_website: sites.filter((v) => !domainOf.get(v)),
    };
  }

  const column = source === "url" ? "url" : "external_id";
  const [opps, items] = await Promise.all([
    db
      .from("opportunities")
      .select("url, external_id")
      .eq("user_id", ctx.userId)
      .in(column, values),
    db
      .from("seen_items")
      .select("url, external_id")
      .eq("user_id", ctx.userId)
      .in(column, values),
  ]);
  if (opps.error || items.error)
    throw new Error("Could not read the seen items.");
  for (const row of [...opps.data, ...items.data]) {
    const value = row[column];
    if (value) known.add(value);
  }
  return {
    seen: values.filter((v) => known.has(v)),
    new: values.filter((v) => !known.has(v)),
  };
};
