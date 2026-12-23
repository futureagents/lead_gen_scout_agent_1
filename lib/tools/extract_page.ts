import "server-only";
import { z } from "zod";
import { scrapeJson } from "@/lib/integrations/firecrawl";
import { untrusted } from "@/lib/tools/untrusted";
import type { ScoutTool } from "@/lib/tools/types";

export const definition: ScoutTool["definition"] = {
  name: "extract_page",
  description:
    "Pull lead details from one page as structured fields: company name, emails, phones, founder or owner, city, services, Instagram, LinkedIn, WhatsApp button, contact form. Use it in Enrich on the contact, about or team page, and in Assess to check for a WhatsApp button or contact form. Run it on a contact or about page, not the home page. The founder is empty unless a real person's name is on the page.",
  input_schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      url: { type: "string", description: "The page URL." },
    },
    required: ["url"],
  },
};

const input = z.object({ url: z.string().trim().min(1) });

const PROMPT =
  "Extract lead details for this company. Only return a founder name if a real person's name appears on the page; otherwise leave it empty.";

const SCHEMA = {
  type: "object",
  properties: {
    company_name: { type: "string" },
    emails: { type: "array", items: { type: "string" } },
    phones: { type: "array", items: { type: "string" } },
    founder_or_owner: { type: "string" },
    city: { type: "string" },
    services: { type: "array", items: { type: "string" } },
    instagram: { type: "string" },
    linkedin: { type: "string" },
    has_whatsapp_button: { type: "boolean" },
    has_contact_form: { type: "boolean" },
  },
};

const strings = z.array(z.string()).nullish().catch(undefined);
const text = z.string().nullish().catch(undefined);
const flag = z.boolean().nullish().catch(undefined);

const output = z.object({
  company_name: text,
  emails: strings,
  phones: strings,
  founder_or_owner: text,
  city: text,
  services: strings,
  instagram: text,
  linkedin: text,
  has_whatsapp_button: flag,
  has_contact_form: flag,
});

export const handler: ScoutTool["handler"] = async (raw) => {
  const parsed = input.safeParse(raw);
  if (!parsed.success) throw new Error("extract_page needs a `url`.");
  const json = await scrapeJson({
    url: parsed.data.url,
    prompt: PROMPT,
    schema: SCHEMA,
  });
  const f = output.parse(json);
  const wrap = (v: string | null | undefined) =>
    v && v.trim() ? untrusted(v.trim(), 500) : undefined;
  const result: Record<string, unknown> = { url: parsed.data.url };
  const set = (k: string, v: unknown) => {
    if (
      v !== undefined &&
      v !== null &&
      !(Array.isArray(v) && v.length === 0)
    ) {
      result[k] = v;
    }
  };
  set("company_name", wrap(f.company_name));
  set("emails", f.emails ?? undefined);
  set("phones", f.phones ?? undefined);
  set("founder_or_owner", wrap(f.founder_or_owner));
  set("city", wrap(f.city));
  set(
    "services",
    f.services?.map((s) => untrusted(s, 200)),
  );
  set("instagram", f.instagram?.trim() || undefined);
  set("linkedin", f.linkedin?.trim() || undefined);
  set("has_whatsapp_button", f.has_whatsapp_button ?? undefined);
  set("has_contact_form", f.has_contact_form ?? undefined);
  return result;
};

/** The result carries text from outside. The agent loop wraps it as untrusted data. */
export const untrustedResult = true;
