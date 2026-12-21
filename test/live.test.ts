import { expect, test } from "vitest";
import { Live } from "../src/live.js";

test("joins streamed text of one kind, and starts a new item when the kind changes", () => {
  const live = new Live();
  live.begin("a");
  live.stream("a", "think", "Look");
  live.stream("a", "think", "ing");
  live.stream("a", "say", "Found it");
  live.step("a", "Reading cron.ts");
  expect(live.get("a")?.items.map(({ kind, text }) => [kind, text])).toEqual([
    ["think", "Looking"],
    ["say", "Found it"],
    ["step", "Reading cron.ts"],
  ]);
});

test("the version changes with every update, so the dashboard knows to redraw", () => {
  const live = new Live();
  live.begin("a");
  const before = live.get("a")!.version;
  live.step("a", "one");
  expect(live.get("a")!.version).toBeGreaterThan(before);
});

test("a long task can't grow its trace without bound", () => {
  const live = new Live();
  live.begin("a");
  for (let i = 0; i < 1000; i++) live.step("a", `step ${i}`);
  expect(live.get("a")!.items).toHaveLength(400);
});

test("ending hands the trace over once, and an unknown task is ignored", () => {
  const live = new Live();
  live.begin("a");
  live.step("a", "one");
  expect(live.end("a")?.endedAt).toBeDefined();
  expect(live.get("a")).toBeUndefined();
  expect(live.end("a")).toBeUndefined();
  live.step("nope", "ignored");
  expect(live.get("nope")).toBeUndefined();
});
