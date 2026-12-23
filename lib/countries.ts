// Country codes and names, for the Find Leads form and web searches.
// Names come from Intl on the server and are passed to the browser, so both
// always show the same text.

const CODES =
  `AF AX AL DZ AS AD AO AI AQ AG AR AM AW AU AT AZ BS BH BD BB BY BE BZ BJ BM
   BT BO BQ BA BW BR IO BN BG BF BI CV KH CM CA KY CF TD CL CN CX CC CO KM CG
   CD CK CR CI HR CU CW CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FK FO FJ FI
   FR GF PF TF GA GM GE DE GH GI GR GL GD GP GU GT GG GN GW GY HT VA HN HK HU
   IS IN ID IR IQ IE IM IL IT JM JP JE JO KZ KE KI KP KR KW KG LA LV LB LS LR
   LY LI LT LU MO MG MW MY MV ML MT MH MQ MR MU YT MX FM MD MC MN ME MS MA MZ
   MM NA NR NP NL NC NZ NI NE NG NU NF MK MP NO OM PK PW PS PA PG PY PE PH PN
   PL PT PR QA RE RO RU RW BL SH KN LC MF PM VC WS SM ST SA SN RS SC SL SG SX
   SK SI SB SO ZA GS SS ES LK SD SR SJ SE CH SY TW TJ TZ TH TL TG TK TO TT TN
   TR TM TC TV UG UA AE GB US UM UY UZ VU VE VN VG VI WF EH YE ZM ZW XK`
    .trim()
    .split(/\s+/);

const KNOWN = new Set(CODES);

/** Short names people type in Settings. */
const ALIASES: Record<string, string> = {
  uae: "AE",
  emirates: "AE",
  uk: "GB",
  "great britain": "GB",
  england: "GB",
  scotland: "GB",
  wales: "GB",
  usa: "US",
  america: "US",
  "united states of america": "US",
  ksa: "SA",
  holland: "NL",
  "czech republic": "CZ",
  turkey: "TR",
  "south korea": "KR",
  "hong kong": "HK",
};

const names = new Intl.DisplayNames(["en"], { type: "region" });

export function isCountryCode(code: string): boolean {
  return KNOWN.has(code);
}

/** "AE" → "United Arab Emirates". */
export function countryName(code: string): string {
  return (KNOWN.has(code) && names.of(code)) || code;
}

export type CountryOption = {
  code: string;
  name: string;
  /** Other names people type for it, like "uae". */
  aliases: string[];
};

/** Every country, by name. */
export function countryOptions(): CountryOption[] {
  return CODES.map((code) => ({
    code,
    name: countryName(code),
    aliases: Object.keys(ALIASES).filter((alias) => ALIASES[alias] === code),
  })).sort((a, b) => a.name.localeCompare(b.name, "en"));
}

const plain = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/^the /, "")
    .trim();

/** "UAE", "ae" or "United Arab Emirates" → "AE". Null when it is not a country. */
export function matchCountry(text: string): string | null {
  // "U.K." and "U.S.A." lose their dots first.
  const clean = plain(text.replace(/\./g, ""));
  if (!clean) return null;
  if (Object.hasOwn(ALIASES, clean)) return ALIASES[clean] ?? null;
  const code = clean.toUpperCase();
  if (KNOWN.has(code)) return code;
  return CODES.find((c) => plain(countryName(c)) === clean) ?? null;
}
