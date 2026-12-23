// Model prices, in US dollars per one million tokens.
// CHECK every number against the Anthropic pricing page before trusting the
// cost figures: https://platform.claude.com/docs/en/about-claude/pricing
// A model that is not in this table has no price, and a mission that uses it
// does not run. Never guess a price.

export type RateCard = {
  /** Fresh input tokens. */
  input: number;
  output: number;
  /** Input tokens read from the prompt cache. */
  cacheRead: number;
  /** Input tokens written to the prompt cache (5-minute cache). */
  cacheWrite: number;
};

export type ModelPrice = RateCard & {
  /** Some models charge more once the prompt is longer than this. */
  longPrompt?: { overTokens: number } & RateCard;
};

export const MODEL_PRICES: Record<string, ModelPrice> = {
  // Pre-filled from Anthropic's model reference as cached on 3 Nov 2026.
  "claude-haiku-5-5": {
    input: 0.1, // CHECK against the Anthropic pricing page
    output: 0.5, // CHECK against the Anthropic pricing page
    cacheRead: 0.01, // CHECK: 0.1x the input price
    cacheWrite: 0.125, // CHECK: 1.25x the input price
    longPrompt: {
      overTokens: 100_000, // CHECK: prompts longer than this use the prices below
      input: 0.5, // CHECK against the Anthropic pricing page
      output: 2.5, // CHECK against the Anthropic pricing page
      cacheRead: 0.05, // CHECK: 0.1x the input price
      cacheWrite: 0.625, // CHECK: 1.25x the input price
    },
  },
};

/** The token counts of one model call, as `response.usage` reports them. */
export type TokenUsage = {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
};

export function hasPrice(model: string): boolean {
  return Object.hasOwn(MODEL_PRICES, model);
}

/** Every input token of one call: fresh, read from cache and written to cache. */
export function promptTokens(usage: TokenUsage): number {
  return (
    usage.input_tokens +
    (usage.cache_read_input_tokens ?? 0) +
    (usage.cache_creation_input_tokens ?? 0)
  );
}

/** The cost of one model call in US dollars, or null when the model has no price. */
export function costOf(model: string, usage: TokenUsage): number | null {
  if (!hasPrice(model)) return null;
  const price = MODEL_PRICES[model];
  const long = price.longPrompt;
  const card: RateCard =
    long && promptTokens(usage) > long.overTokens ? long : price;
  const dollars =
    (usage.input_tokens * card.input +
      usage.output_tokens * card.output +
      (usage.cache_read_input_tokens ?? 0) * card.cacheRead +
      (usage.cache_creation_input_tokens ?? 0) * card.cacheWrite) /
    1_000_000;
  return dollars;
}
