// The one shape for a business (LeadInput) and the one way to save it
// (saveLead). Every business Scout finds goes through here.
//
// Duplicates merge on the website's root domain. They also merge on a shared
// phone (E.164) or LinkedIn page, but only when the names match too: two
// different businesses can share a reception number, and one must never be
// saved under the other's name. Directory codes are not used, because
// directory pages are refused.
import "server-only";

import {
  parsePhoneNumberFromString,
  type CountryCode,
} from "libphonenumber-js";
import { parse as parseDomain } from "tldts";
import { z } from "zod";

import type { LeadRow } from "@/lib/database.types";
import { createAdminClient } from "@/lib/supabase/admin";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => (value ? value : null));

/** Businesses only. The fields are fixed by Decision 1 in CLAUDE.md. */
export const leadInputSchema = z.object({
  name: z.string().trim().min(1).max(200),
  website: z.string().trim().min(3).max(500),
  /** Optional: worked out from `website` when left empty. */
  domain: optionalText(253),
  country: z
    .string()
    .trim()
    .regex(/^[a-zA-Z]{2}$/, "country must be a 2-letter code like AE")
    .transform((value) => value.toUpperCase()),
  city: optionalText(120),
  niche: optionalText(120),
  source: z.enum(["google_maps", "firecrawl_search", "list_page"]),
  source_url: optionalText(1000),
  phones: z.array(z.string().trim().min(3).max(40)).max(10).default([]),
  emails: z.array(z.string().trim().min(3).max(254)).max(10).default([]),
  linkedin_url: optionalText(500),
  instagram_url: optionalText(500),
  founder_name: optionalText(120),
  founder_linkedin_url: optionalText(500),
  notes: optionalText(1000),
});

export type LeadInput = z.input<typeof leadInputSchema>;

export type MatchKind = "domain" | "phone" | "linkedin";

export type SaveLeadResult =
  | {
      saved: true;
      lead_id: string;
      /** True when the business was already saved and this was merged into it. */
      merged: boolean;
      domain: string;
      /** Emails and phones left out because they are on Do Not Contact. */
      dropped: string[];
      /** What the match was made on, when merged. */
      merged_on?: MatchKind;
      /** Another saved business with the same phone or LinkedIn page but a different name. */
      possible_duplicate?: { name: string; domain: string; same: MatchKind };
    }
  | { saved: false; reason: string };

// Emails Scout never keeps (CLAUDE.md, Enrich rules).
const BLOCKED_LOCAL = /^(careers|hr|jobs|recruit[a-z0-9._-]*|hireme)$/;

/** True for careers@, hr@, jobs@, recruit*@ and hireme@ addresses. */
export function isBlockedEmail(email: string): boolean {
  const at = email.lastIndexOf("@");
  return at < 1 || BLOCKED_LOCAL.test(email.slice(0, at).toLowerCase());
}

/**
 * "https://www.Example.co.uk/about" → "example.co.uk". Null when it is not a real site.
 * On a free site builder each site is its own business, so the first part is
 * kept: "smile.wixsite.com" stays "smile.wixsite.com".
 */
export function rootDomain(website: string): string | null {
  const text = website.trim().toLowerCase();
  const hosted = parseDomain(text, { allowPrivateDomains: true });
  if (hosted.domain && hosted.isPrivate) return hosted.domain;
  const parsed = parseDomain(text);
  return parsed.domain && parsed.isIcann ? parsed.domain : null;
}

/** A clean http(s) link, or null. "smile.ae" becomes "https://smile.ae/". */
export function httpUrl(value: string | null | undefined): string | null {
  const text = value?.trim();
  if (!text) return null;
  try {
    const url = new URL(
      /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`,
    );
    const isWeb = url.protocol === "https:" || url.protocol === "http:";
    if (!isWeb || url.username || url.password) return null;
    return url.hostname.includes(".") ? url.href : null;
  } catch {
    return null;
  }
}

// Sites that list many businesses, plus social networks and marketplaces.
// A page there is never a business's own website.
// These use one name with many country endings (yelp.com, yelp.co.uk, ...).
const LISTING_NAMES = new Set(
  `yelp tripadvisor yellowpages facebook instagram linkedin youtube tiktok
   pinterest google amazon doctolib doctoralia treatwell trustpilot glassdoor
   foursquare kompass cylex hotfrog infobel justdial indiamart gumtree olx
   craigslist groupon opentable zomato homeadvisor checkatrade europages
   wikipedia dubizzle propertyfinder`
    .trim()
    .split(/\s+/),
);
// These words are too common to block under every ending.
const LISTING_DOMAINS = new Set(
  `x.com twitter.com threads.net threads.com fb.com wa.me whatsapp.com t.me
   linktr.ee reddit.com quora.com medium.com goo.gl g.page bing.com apple.com
   yell.com thomsonlocal.com 192.com freeindex.co.uk scoot.co.uk bark.com
   rightmove.co.uk zoopla.co.uk onthemarket.com ratedpeople.com whatclinic.com
   nhs.uk trustatrader.com mybuilder.com reed.co.uk totaljobs.com
   zocdoc.com healthgrades.com vitals.com webmd.com ratemds.com opencare.com
   angi.com thumbtack.com houzz.com bbb.org manta.com mapquest.com
   chamberofcommerce.com superpages.com citysearch.com whitepages.com
   merchantcircle.com zillow.com realtor.com redfin.com trulia.com apartments.com
   avvo.com findlaw.com justia.com lawyers.com superlawyers.com martindale.com
   nextdoor.com indeed.com ziprecruiter.com monster.com crunchbase.com
   zoominfo.com dnb.com opencorporates.com bloomberg.com apollo.io rocketreach.co
   clutch.co goodfirms.co designrush.com sortlist.com themanifest.com upcity.com
   g2.com capterra.com getapp.com upwork.com fiverr.com freelancer.com
   behance.net dribbble.com
   practo.com sulekha.com tradeindia.com exportersindia.com lybrate.com
   credihealth.com magicbricks.com 99acres.com housing.com nobroker.in
   urbancompany.com naukri.com shiksha.com collegedunia.com urbanpro.com
   zaubacorp.com tofler.in asklaila.com grotal.com
   bayut.com okadoc.com yellowpages-uae.com atninfo.com connect.ae dcciinfo.ae
   zawya.com servicemarket.com bayt.com naukrigulf.com edarabia.com haraj.com.sa
   vezeeta.com altibbi.com
   truelocal.com.au whitepages.com.au hipages.com.au oneflare.com.au
   healthengine.com.au hotdoc.com.au realestate.com.au domain.com.au
   productreview.com.au wordofmouth.com.au localsearch.com.au
   yellow.co.nz finda.co.nz n49.com canada411.ca canpages.ca realtor.ca
   homestars.com lawyerlocate.ca
   jameda.de gelbeseiten.de dasoertliche.de 11880.com immobilienscout24.de
   anwalt.de herold.at local.ch search.ch comparis.ch
   pagesjaunes.fr societe.com seloger.com paginasamarillas.es paginegialle.it
   idealista.com immobiliare.it miodottore.it goudengids.nl goudengids.be
   zorgkaartnederland.nl funda.nl eniro.se hitta.se gulesider.no krak.dk
   znanylekarz.pl panoramafirm.pl aleo.com firmy.cz 2gis.com 2gis.ae 2gis.ru
   yandex.ru yandex.com avito.ru
   streetdirectory.com sgpbusiness.com propertyguru.com.sg 99.co carousell.sg
   halodoc.com alodokter.com businesslist.ph businesslist.com.ng
   businesslist.co.ke vconnect.com jiji.ng yellow.co.za brabys.com snupit.co.za
   property24.com recomed.co.za
   mercadolibre.com mercadolivre.com.br guiamais.com.br telelistas.net
   booking.com agoda.com expedia.com hotels.com airbnb.com viator.com
   getyourguide.com fresha.com booksy.com vagaro.com mindbodyonline.com
   classpass.com setmore.com deliveroo.com ubereats.com talabat.com swiggy.com
   doordash.com grubhub.com`
    .trim()
    .split(/\s+/),
);

/** True for directories, listing sites, marketplaces, social networks and government sites. */
export function isListingSite(website: string): boolean {
  const parsed = parseDomain(website.trim().toLowerCase());
  if (!parsed.domain) return false;
  return (
    LISTING_NAMES.has(parsed.domainWithoutSuffix ?? "") ||
    LISTING_DOMAINS.has(parsed.domain) ||
    /^(gov|gob|gouv|govt|mil)(\.|$)/.test(parsed.publicSuffix ?? "")
  );
}

function socialPath(link: string, site: string): string[] | null {
  const url = httpUrl(link);
  if (!url || rootDomain(url) !== site) return null;
  return new URL(url).pathname.split("/").filter(Boolean);
}

/** One form for a company's LinkedIn page, or null (a person's page is not a company's). */
export function linkedinCompanyUrl(link: string | null): string | null {
  const [kind, slug] = (link && socialPath(link, "linkedin.com")) || [];
  return slug && /^(company|school|showcase)$/i.test(kind ?? "")
    ? `https://www.linkedin.com/${kind!.toLowerCase()}/${slug.toLowerCase()}`
    : null;
}

/** One form for an Instagram profile, or null for a post, reel or story. */
export function instagramProfileUrl(link: string | null): string | null {
  const [name] = (link && socialPath(link, "instagram.com")) || [];
  return name &&
    /^[a-z0-9._]{1,30}$/i.test(name) &&
    !/^(p|tv|reel|reels|explore|stories|accounts|share|about|legal|developer)$/i.test(
      name,
    )
    ? `https://www.instagram.com/${name.toLowerCase()}`
    : null;
}

/** A phone number in E.164 form (+971…), or null when it cannot be read. */
export function toE164(phone: string, country: string): string | null {
  const parsed = parsePhoneNumberFromString(phone, country as CountryCode);
  return parsed?.isValid() ? parsed.number : null;
}

export function normalizeEmail(email: string): string | null {
  const clean = email.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) ? clean : null;
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

const FREE_MAIL_NAMES =
  /^(gmail|googlemail|outlook|hotmail|live|msn|yahoo|ymail|icloud|me|mac|aol|proton|protonmail|gmx|zoho|zohomail|yandex|mail|web|rediffmail|btinternet|btconnect|sky|virginmedia|talktalk|orange|wanadoo|free|laposte|sfr|t-online|freenet|libero|virgilio|tin|alice|telefonica|terra|uol|bol|comcast|verizon|att|sbcglobal|bigpond|optusnet|xtra|shaw|rogers|bell|telus|naver|daum|qq|163|126|emirates|eim|ziggo|kpnmail|planet|telenet|skynet|bluewin|wp|o2|onet|interia|seznam)$/;

/**
 * True when the email is on the business's own domain or a free mail service.
 * Any other address belongs to another company (a web agency, a widget).
 */
export function isOwnEmail(email: string, domain: string): boolean {
  const host = email.slice(email.lastIndexOf("@") + 1);
  const parsed = parseDomain(host);
  return (
    rootDomain(host) === domain ||
    FREE_MAIL_NAMES.test(parsed.domainWithoutSuffix ?? "")
  );
}

// Words that say what a business is, not which one it is.
const COMMON_WORDS = new Set(
  `the and of for in at by a an llc ltd limited inc pvt private plc gmbh fz fze
   fzco fzc dmcc wll sarl srl bv pty corp corporation co company group holding
   clinic center centre studio agency service solution shop store office
   firm practice salon hospital medical international global`
    .trim()
    .split(/\s+/),
);

function words(text: string | null): string[] {
  return (text ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean)
    .map((word) =>
      word.endsWith("ies")
        ? `${word.slice(0, -3)}y`
        : word.length > 3 && word.endsWith("s")
          ? word.slice(0, -1)
          : word,
    );
}

/**
 * True when two names look like the same business. The niche, the city and
 * common words do not count: "Smile Dental Clinic" and "Bright Dental Clinic"
 * are two businesses, "Smile Dental" and "Smile Clinic Dubai" are one.
 */
export function sameBusinessName(
  a: string,
  b: string,
  context: (string | null)[] = [],
): boolean {
  const ignore = new Set([...COMMON_WORDS, ...context.flatMap(words)]);
  const [wordsA, wordsB] = [new Set(words(a)), new Set(words(b))];
  const [ownA, ownB] = [wordsA, wordsB].map(
    (set) => new Set([...set].filter((word) => !ignore.has(word))),
  ) as [Set<string>, Set<string>];
  if (ownA.size === 0 || ownB.size === 0) {
    // Nothing distinctive in a name: only the same words count as the same name.
    return (
      wordsA.size > 0 &&
      wordsA.size === wordsB.size &&
      [...wordsA].every((word) => wordsB.has(word))
    );
  }
  const [small, large] = ownA.size <= ownB.size ? [ownA, ownB] : [ownB, ownA];
  return [...small].every((word) => large.has(word));
}

/** A saved business that shares the domain, a phone or the LinkedIn page. */
export type MergeCandidate = Pick<
  LeadRow,
  "id" | "name" | "domain" | "city" | "niche" | "phones" | "linkedin_url"
> & { do_not_contact_at?: string | null };

export type MergeDecision<T extends MergeCandidate> =
  | { action: "insert"; possibleDuplicate?: { lead: T; same: MatchKind } }
  | { action: "merge"; lead: T; same: MatchKind }
  | { action: "refuse"; same: MatchKind };

/** Decides what to do with a new find. No database here, so it can be tested. */
export function decideMerge<T extends MergeCandidate>(
  incoming: Pick<
    MergeCandidate,
    "name" | "domain" | "city" | "niche" | "phones" | "linkedin_url"
  >,
  candidates: T[],
): MergeDecision<T> {
  const matches: { lead: T; same: MatchKind }[] = [];
  for (const lead of candidates) {
    if (lead.domain === incoming.domain) {
      matches.push({ lead, same: "domain" });
    } else if (
      incoming.linkedin_url !== null &&
      lead.linkedin_url === incoming.linkedin_url
    ) {
      matches.push({ lead, same: "linkedin" });
    } else if (lead.phones.some((phone) => incoming.phones.includes(phone))) {
      matches.push({ lead, same: "phone" });
    }
  }
  // Anything shared with a business marked Do Not Contact stays out of view.
  const blocked = matches.find(({ lead }) => lead.do_not_contact_at);
  if (blocked) return { action: "refuse", same: blocked.same };

  const same =
    matches.find((match) => match.same === "domain") ??
    matches.find(({ lead }) =>
      sameBusinessName(lead.name, incoming.name, [
        lead.city,
        lead.niche,
        incoming.city,
        incoming.niche,
      ]),
    );
  if (same) return { action: "merge", ...same };
  return matches[0]
    ? { action: "insert", possibleDuplicate: matches[0] }
    : { action: "insert" };
}

/**
 * Which of these the user has put on Do Not Contact.
 * An email also counts when its domain is listed.
 */
export async function findDoNotContact(
  userId: string,
  check: { emails?: string[]; phones?: string[]; domains?: string[] },
): Promise<{ emails: Set<string>; phones: Set<string>; domains: Set<string> }> {
  const emails = unique((check.emails ?? []).map((e) => e.toLowerCase()));
  const phones = unique((check.phones ?? []).map((p) => p.toLowerCase()));
  const emailDomains = emails
    .map((email) => rootDomain(email.slice(email.lastIndexOf("@") + 1)))
    .filter((d): d is string => d !== null);
  const domains = unique([
    ...(check.domains ?? []).map((d) => d.toLowerCase()),
    ...emailDomains,
  ]);
  const values = unique([...emails, ...phones, ...domains]);
  const found = {
    emails: new Set<string>(),
    phones: new Set<string>(),
    domains: new Set<string>(),
  };
  if (values.length === 0) return found;

  const { data, error } = await createAdminClient()
    .from("do_not_contact")
    .select("kind, value")
    .eq("user_id", userId)
    .in("value", values);
  if (error) throw new Error("Could not read the Do Not Contact list.");

  for (const row of data) {
    if (row.kind === "email") found.emails.add(row.value);
    else if (row.kind === "phone") found.phones.add(row.value);
    else found.domains.add(row.value);
  }
  // An email on a listed domain is listed too.
  for (const email of emails) {
    const domain = rootDomain(email.slice(email.lastIndexOf("@") + 1));
    if (domain && found.domains.has(domain)) found.emails.add(email);
  }
  return found;
}

/** Fills only the empty fields of a saved lead and adds new phones and emails. */
function mergeInto(
  existing: LeadRow,
  lead: {
    city: string | null;
    niche: string | null;
    source_url: string | null;
    phones: string[];
    emails: string[];
    linkedin_url: string | null;
    instagram_url: string | null;
    founder_name: string | null;
    founder_linkedin_url: string | null;
    notes: string | null;
  },
) {
  return {
    city: existing.city ?? lead.city,
    niche: existing.niche ?? lead.niche,
    source_url: existing.source_url ?? lead.source_url,
    phones: unique([...existing.phones, ...lead.phones]),
    emails: unique([...existing.emails, ...lead.emails]),
    linkedin_url: existing.linkedin_url ?? lead.linkedin_url,
    instagram_url: existing.instagram_url ?? lead.instagram_url,
    founder_name: existing.founder_name ?? lead.founder_name,
    founder_linkedin_url:
      existing.founder_linkedin_url ?? lead.founder_linkedin_url,
    notes: existing.notes ?? lead.notes,
  };
}

/**
 * Saves one business for one user. A business already saved is merged, never
 * saved twice (see decideMerge). Directories and social pages are refused.
 * So is a domain on Do Not Contact and a business the user marked "do not
 * contact"; single listed emails and phones are left out.
 */
export async function saveLead(
  userId: string,
  input: unknown,
): Promise<SaveLeadResult> {
  const parsed = leadInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      saved: false,
      reason: `The business details are not valid: ${z.prettifyError(parsed.error).slice(0, 400)}`,
    };
  }
  const lead = parsed.data;

  const website = httpUrl(lead.website);
  const domain = website ? rootDomain(website) : null;
  if (!website || !domain) {
    return {
      saved: false,
      reason:
        "The website is not a real web address, so the business has no domain.",
    };
  }
  if (isListingSite(website)) {
    return {
      saved: false,
      reason: `${domain} is a directory, listing or social site, not the business's own website.`,
    };
  }

  const phones = unique(
    lead.phones
      .map((phone) => toE164(phone, lead.country))
      .filter((p): p is string => p !== null),
  );
  const emails = unique(
    lead.emails
      .map(normalizeEmail)
      .filter(
        (e): e is string =>
          e !== null && !isBlockedEmail(e) && isOwnEmail(e, domain),
      ),
  );

  const listed = await findDoNotContact(userId, {
    emails,
    phones,
    domains: [domain],
  });
  if (listed.domains.has(domain)) {
    return {
      saved: false,
      reason: `${domain} is on the Do Not Contact list, so the business was not saved.`,
    };
  }
  const dropped = [
    ...emails.filter((e) => listed.emails.has(e)),
    ...phones.filter((p) => listed.phones.has(p)),
  ];
  const fields = {
    city: lead.city,
    niche: lead.niche,
    source_url: httpUrl(lead.source_url),
    phones: phones.filter((p) => !listed.phones.has(p)),
    emails: emails.filter((e) => !listed.emails.has(e)),
    linkedin_url: linkedinCompanyUrl(lead.linkedin_url),
    instagram_url: instagramProfileUrl(lead.instagram_url),
    founder_name: lead.founder_name,
    founder_linkedin_url: /linkedin\.com\/in\//i.test(
      lead.founder_linkedin_url ?? "",
    )
      ? httpUrl(lead.founder_linkedin_url)
      : null,
    notes: lead.notes,
  };

  const db = createAdminClient();

  /** Every saved business that shares the domain, a phone or the LinkedIn page. */
  const findCandidates = async (): Promise<LeadRow[]> => {
    const mine = () => db.from("leads").select("*").eq("user_id", userId);
    const found = await Promise.all([
      mine().eq("domain", domain),
      ...(fields.phones.length > 0
        ? [mine().overlaps("phones", fields.phones).limit(20)]
        : []),
      ...(fields.linkedin_url
        ? [mine().eq("linkedin_url", fields.linkedin_url).limit(20)]
        : []),
    ]);
    const byId = new Map<string, LeadRow>();
    for (const { data, error } of found) {
      if (error) throw new Error("Could not read the saved businesses.");
      for (const row of data) byId.set(row.id, row);
    }
    return [...byId.values()];
  };

  const decide = async () =>
    decideMerge({ name: lead.name, domain, ...fields }, await findCandidates());

  /** Merges or refuses. Null means the business is new. */
  const settle = async (
    decision: MergeDecision<LeadRow>,
  ): Promise<SaveLeadResult | null> => {
    if (decision.action === "insert") return null;
    if (decision.action === "refuse") {
      return {
        saved: false,
        reason:
          "This matches a business the user marked do not contact, so it was not saved.",
      };
    }
    const updated = await db
      .from("leads")
      .update(mergeInto(decision.lead, fields))
      .eq("id", decision.lead.id)
      .eq("user_id", userId);
    if (updated.error) throw new Error("Could not update the saved business.");
    return {
      saved: true,
      lead_id: decision.lead.id,
      merged: true,
      merged_on: decision.same,
      domain: decision.lead.domain,
      dropped,
    };
  };

  const decision = await decide();
  const settled = await settle(decision);
  if (settled) return settled;

  const twin =
    decision.action === "insert" ? decision.possibleDuplicate : undefined;
  const twinNote = twin
    ? `Same ${twin.same === "phone" ? "phone number" : "LinkedIn page"} as ${twin.lead.name} (${twin.lead.domain}). Check if it is the same business.`
    : null;

  const inserted = await db
    .from("leads")
    .insert({
      user_id: userId,
      name: lead.name,
      website,
      domain,
      country: lead.country,
      source: lead.source,
      ...fields,
      notes: [fields.notes, twinNote].filter(Boolean).join(" ") || null,
    })
    .select("id")
    .single();
  if (inserted.error) {
    // 23505: another call saved the same domain a moment ago. Merge into it.
    if (inserted.error.code === "23505") {
      const again = await settle(await decide());
      if (again) return again;
    }
    throw new Error("Could not save the business.");
  }
  return {
    saved: true,
    lead_id: inserted.data.id,
    merged: false,
    domain,
    dropped,
    ...(twin
      ? {
          possible_duplicate: {
            name: twin.lead.name,
            domain: twin.lead.domain,
            same: twin.same,
          },
        }
      : {}),
  };
}
