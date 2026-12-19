import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { openDb } from "../src/memory/db.js";
import { MemoryStore, score, toQuery, type Memory } from "../src/memory/store.js";

const store = () => new MemoryStore(openDb(join(mkdtempSync(join(tmpdir(), "ox-mem-")), "ox.db")));

const memory = (over: Partial<Memory> = {}): Memory => ({
  id: "mem_1",
  repo: "dply",
  kind: "convention",
  subject: "s",
  body: "b",
  helped: 0,
  hurt: 0,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  ...over,
});

test("turns a typed task into something FTS5 will accept", () => {
  // Punctuation is syntax to FTS5, so a raw task would be a syntax error.
  expect(toQuery("fix the flaky test in auth.spec.ts!")).toBe('"fix" OR "flaky" OR "test" OR "auth" OR "spec"');
  // Stop words and very short words carry no signal.
  expect(toQuery("the and for a an")).toBe("");
  expect(toQuery("")).toBe("");
});

test("finds a note by what the task is about", () => {
  const memories = store();
  memories.save({ repo: "dply", kind: "command", subject: "tests", body: "Run the suite with pnpm test, never npm test." });
  memories.save({ repo: "dply", kind: "layout", subject: "cost model", body: "Pricing lives in src/aws/prices.ts." });

  const found = memories.recall("dply", "the pnpm test suite is failing");
  expect(found[0]?.subject).toBe("tests");
});

test("keeps one repository's knowledge out of another's", () => {
  const memories = store();
  memories.save({ repo: "dply", kind: "command", subject: "tests", body: "pnpm test" });
  expect(memories.recall("other", "how do I run the tests")).toEqual([]);
});

test("rules and mistakes are always in scope, matched or not", () => {
  const memories = store();
  memories.save({ repo: "dply", kind: "rule", subject: "generated files", body: "Never edit dply.schema.json by hand." });
  memories.save({ repo: "dply", kind: "layout", subject: "cli", body: "Commands live in src/commands." });

  // The task says nothing about schemas, but the rule still has to apply —
  // that is the point of a rule: it binds the task that forgot to mention it.
  const found = memories.recall("dply", "add a new command for listing releases");
  expect(found.map((m) => m.subject)).toContain("generated files");
});

test("updating a subject replaces the note instead of stacking a second one", () => {
  const memories = store();
  memories.save({ repo: "dply", kind: "command", subject: "tests", body: "npm test" });
  memories.save({ repo: "dply", kind: "command", subject: "Tests", body: "pnpm test" });

  const live = memories.list("dply");
  expect(live).toHaveLength(1);
  expect(live[0]?.body).toBe("pnpm test");
});

test("a retired note is kept but never recalled", () => {
  const memories = store();
  const wrong = memories.save({ repo: "dply", kind: "command", subject: "tests", body: "npm test" });
  memories.retire(wrong.id, "the project uses pnpm");

  expect(memories.recall("dply", "run the tests")).toEqual([]);
  expect(memories.list("dply")).toEqual([]);
  // Still on record: being wrong is worth remembering.
  expect(memories.list("dply", true)).toHaveLength(1);
  expect(memories.get(wrong.id)?.retiredCause).toBe("the project uses pnpm");
});

test("an outcome credits or blames every note the task saw", () => {
  const memories = store();
  const db = openDb(join(mkdtempSync(join(tmpdir(), "ox-mem-")), "ox.db"));
  const fresh = new MemoryStore(db);
  db.prepare(
    "INSERT INTO episodes (id, repo, request, status, started_at) VALUES ('ep_1','dply','x','shipped','2026-12-19T00:00:00Z')",
  ).run();
  const used = fresh.save({ repo: "dply", kind: "command", subject: "tests", body: "pnpm test" });
  fresh.noteRecall("ep_1", [used]);

  fresh.settle("ep_1", true);
  expect(fresh.get(used.id)?.helped).toBe(1);
  fresh.settle("ep_1", false);
  expect(fresh.get(used.id)?.hurt).toBe(1);
  expect(memories.list("dply")).toEqual([]); // the other store is untouched
});

test("trust beats relevance: a note that preceded failures sinks", () => {
  const matched = 1;
  const neutral = score(memory({ kind: "convention" }), matched);
  const proved = score(memory({ kind: "convention", helped: 4 }), matched);
  const harmful = score(memory({ kind: "convention", hurt: 3 }), matched);

  expect(proved).toBeGreaterThan(neutral);
  expect(harmful).toBeLessThan(neutral);
  // Being wrong costs more than being right earns.
  expect(neutral - harmful).toBeGreaterThan(proved - neutral);
});

test("an owner's rule outranks a guessed convention on the same match", () => {
  expect(score(memory({ kind: "rule" }), 1)).toBeGreaterThan(score(memory({ kind: "convention" }), 1));
});

test("a note nobody has touched for months loses ground", () => {
  const old = new Date(Date.now() - 200 * 24 * 3600 * 1000).toISOString();
  expect(score(memory({ updatedAt: old }), 1)).toBeLessThan(score(memory(), 1));
});
