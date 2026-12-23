// Builds public/cities/<country>.json, the City list in the Find Leads form.
// Run it again only to refresh the list:
//
//   1. From https://download.geonames.org/export/dump/ download and unzip
//      cities5000.zip and cities500.zip, plus admin1CodesASCII.txt, in one folder.
//   2. npx tsx scripts/build-cities.ts <that folder>
//
// Data: GeoNames (https://www.geonames.org), CC BY 4.0.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { countryOptions } from "../lib/countries";

/** Parts of a city, and places that are empty, ruined or historical. */
const NOT_A_CITY = new Set(["PPLX", "PPLH", "PPLQ", "PPLW", "PPLCH"]);
/** With fewer cities than this, places down to 500 people are listed too. */
const FEW = 20;
/** A city this many times bigger than its namesakes keeps the plain name. */
const CLEARLY_BIGGER = 10;

type City = { name: string; region: string; people: number };

const folder = process.argv[2];
if (!folder) {
  console.error("Usage: npx tsx scripts/build-cities.ts <GeoNames folder>");
  process.exit(1);
}

const lines = (file: string) =>
  readFileSync(join(folder, file), "utf8").split("\n").filter(Boolean);

const regions = new Map(
  lines("admin1CodesASCII.txt").map((line) => {
    const [code, name] = line.split("\t");
    return [code, name] as const;
  }),
);

function readCities(file: string): Map<string, City[]> {
  const byCountry = new Map<string, City[]>();
  for (const line of lines(file)) {
    const cells = line.split("\t");
    if (NOT_A_CITY.has(cells[7])) continue;
    const country = cells[8];
    const list = byCountry.get(country) ?? [];
    list.push({
      name: cells[1].trim(),
      region: regions.get(`${country}.${cells[10]}`) ?? "",
      people: Number(cells[14]),
    });
    byCountry.set(country, list);
  }
  return byCountry;
}

/** Names, biggest city first. Namesakes get their region: "Portland, Maine". */
function names(cities: City[]): string[] {
  const sorted = [...cities].sort(
    (a, b) => b.people - a.people || a.name.localeCompare(b.name, "en"),
  );
  const sameName = new Map<string, City[]>();
  for (const city of sorted) {
    const list = sameName.get(city.name);
    if (list) list.push(city);
    else sameName.set(city.name, [city]);
  }
  const labels = sorted.map((city) => {
    const [first, second] = sameName.get(city.name) ?? [];
    const plain =
      !second ||
      !city.region ||
      (city === first && first.people >= second.people * CLEARLY_BIGGER);
    return plain ? city.name : `${city.name}, ${city.region}`;
  });
  return [...new Set(labels)];
}

const big = readCities("cities5000.txt");
const small = readCities("cities500.txt");
const out = join(process.cwd(), "public", "cities");
mkdirSync(out, { recursive: true });

let total = 0;
const none: string[] = [];
for (const { code } of countryOptions()) {
  const cities = big.get(code) ?? [];
  const list = names(cities.length < FEW ? (small.get(code) ?? []) : cities);
  if (list.length === 0) none.push(code);
  total += list.length;
  writeFileSync(join(out, `${code}.json`), JSON.stringify(list));
}
console.log(`${total} cities. No cities for: ${none.join(", ") || "none"}.`);
