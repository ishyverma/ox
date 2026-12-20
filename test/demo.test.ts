import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { openDemo, seed } from "../src/demo.js";
import { openDb } from "../src/memory/db.js";
import { Episodes } from "../src/memory/episodes.js";
import { MemoryStore } from "../src/memory/store.js";

const fresh = () => openDb(join(mkdtempSync(join(tmpdir(), "ox-demo-")), "demo.db"));

test("six weeks of history, ending in the current week, and nothing in the future", () => {
  const db = fresh();
  const today = new Date("2026-12-19T15:00:00Z");
  seed(db, today);
  const episodes = new Episodes(db);

  const weeks = episodes.curve().filter((week) => week.mergeRate !== null);
  expect(weeks).toHaveLength(6);
  expect(weeks.at(-1)?.week).toBe("2026-12-14");
  const latest = Math.max(...episodes.recent(500).map((e) => Date.parse(e.startedAt)));
  expect(latest).toBeLessThanOrEqual(Date.now());
});

test("the curve it draws actually improves, since that is what it exists to show", () => {
  const db = fresh();
  seed(db, new Date("2026-12-19T15:00:00Z"));
  const weeks = new Episodes(db).curve().filter((week) => week.cleanRate !== null && week.cleanRate !== undefined);
  expect(weeks[0]!.cleanRate!).toBeLessThan(weeks.at(-1)!.cleanRate!);
});

test("comes with notes, including one retired for being wrong", () => {
  const db = fresh();
  seed(db);
  const memories = new MemoryStore(db);
  expect(memories.list("dply").length).toBeGreaterThan(3);
  expect(memories.list("dply", true).some((note) => note.retiredAt)).toBe(true);
});

test("starts fresh each time, and only ever removes its own file", () => {
  const dir = mkdtempSync(join(tmpdir(), "ox-demo-"));
  const real = join(dir, "ox.db");
  writeFileSync(real, "the owner's real database");
  const demo = join(dir, "ox-demo.db");

  const first = openDemo(demo);
  const once = new Episodes(first).recent(500).length;
  first.close();
  const again = openDemo(demo);
  // Fresh: one copy of the history, not two.
  expect(once).toBeGreaterThan(0);
  expect(new Episodes(again).recent(500).length).toBe(once);
  // And the owner's database beside it is untouched.
  expect(existsSync(real)).toBe(true);
});

test("each demo task carries what the dashboard's thread shows: its notes, its chat app and any correction", () => {
  const db = fresh();
  seed(db);
  const episodes = new Episodes(db);
  const memories = new MemoryStore(db);
  const all = episodes.recent(500);
  for (const episode of all) {
    expect(memories.recalledBy(episode.id).length).toBeGreaterThan(0);
    expect(["telegram", "slack", "discord", "whatsapp"]).toContain(episodes.channelOf(episode.id));
  }
  const edited = all.find((episode) => episode.verdict === "merged_edited")!;
  expect(episodes.correctionOf(edited.id)).toContain("src/cron.ts");
  expect(episodes.correctionOf(all.find((episode) => episode.verdict === "merged_clean")!.id)).toBeUndefined();
  // Some notes say which task taught them.
  expect(memories.list().some((note) => all.some((episode) => episode.id === note.sourceId))).toBe(true);
});
