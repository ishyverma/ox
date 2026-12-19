import { expect, test } from "vitest";
import { costOf, usd } from "../src/cost.js";

test("prices each kind of token at its own rate", () => {
  // One million of each on Opus 5.5: 4 + 20 + 5 + 0.2.
  const all = costOf("claude-opus-5-5", {
    input_tokens: 1_000_000,
    output_tokens: 1_000_000,
    cache_creation_input_tokens: 1_000_000,
    cache_read_input_tokens: 1_000_000,
  });
  expect(all).toBeCloseTo(29.2, 6);
});

test("a cached read is far cheaper than fresh input", () => {
  const fresh = costOf("claude-opus-5-5", { input_tokens: 100_000, output_tokens: 0 });
  const cached = costOf("claude-opus-5-5", { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 100_000 });
  expect(cached * 20).toBeCloseTo(fresh, 6);
});

test("an unknown model is priced high, so a cap fires early rather than late", () => {
  const usage = { input_tokens: 1000, output_tokens: 1000 };
  expect(costOf("some-future-model", usage)).toBe(costOf("claude-opus-5-5", usage));
});

test("shows money the way a person reads it", () => {
  expect(usd(0)).toBe("$0.00");
  expect(usd(0.004)).toBe("<$0.01");
  expect(usd(1.5)).toBe("$1.50");
});
