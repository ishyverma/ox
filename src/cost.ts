/**
 * What a task cost, in dollars.
 *
 * Priced per kind of token, because they differ by two orders of magnitude: a
 * cached read of the system prompt costs a twentieth of fresh input, and a
 * cache write costs more than it. Counting everything at the input rate would
 * be wrong in both directions at once.
 */

/** US dollars per million tokens. Check https://platform.claude.com/pricing before relying on these. */
export const PRICES: Record<string, { input: number; output: number; cacheWrite: number; cacheRead: number }> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01 },
};

export interface Usage {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
}

export function costOf(model: string, usage: Usage): number {
  // An unknown model is priced as the most expensive one we know, so a cap
  // fires early rather than late.
  const rate = PRICES[model] ?? PRICES["claude-opus-5-5"]!;
  return (
    (usage.input_tokens * rate.input +
      usage.output_tokens * rate.output +
      (usage.cache_creation_input_tokens ?? 0) * rate.cacheWrite +
      (usage.cache_read_input_tokens ?? 0) * rate.cacheRead) /
    1_000_000
  );
}

export const usd = (amount: number): string => (amount > 0 && amount < 0.01 ? "<$0.01" : `$${amount.toFixed(2)}`);
