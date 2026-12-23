// Fixed currency table. There is no FX API in this project.
//
// Rates are the US dollars you get for ONE unit of the currency.
// Set on 22 Dec 2026 from the European Central Bank's published rates (AED is
// pegged to the dollar). CHECK them against a currency site every few months
// and change the date when you do.
export const FX_RATES_DATE = "2026-12-22";

export const USD_PER_UNIT: Readonly<Record<string, number>> = {
  USD: 1,
  INR: 0.01078, // CHECK
  EUR: 1.069, // CHECK
  GBP: 1.2786, // CHECK
  AUD: 0.6495, // CHECK
  CAD: 0.6966, // CHECK
  AED: 0.2723, // fixed peg: 3.6725 AED = 1 USD
  SGD: 0.7686, // CHECK
};

/** The amount in US dollars, or null when the currency is not in the table. Never a guess. */
export function toUsd(
  amount: number | null | undefined,
  currency: string | null | undefined,
): number | null {
  if (typeof amount !== "number" || !Number.isFinite(amount) || !currency) {
    return null;
  }
  const code = currency.trim().toUpperCase();
  if (!Object.hasOwn(USD_PER_UNIT, code)) return null;
  return Math.round(amount * USD_PER_UNIT[code] * 100) / 100;
}
