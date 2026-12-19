import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vitest";
import { migrate, openDb } from "../src/memory/db.js";
import { SCHEMA, SCHEMA_VERSION } from "../src/memory/schema.js";

const path = () => join(mkdtempSync(join(tmpdir(), "ox-db-")), "ox.db");
const version = (db: DatabaseSync) => (db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
const columns = (db: DatabaseSync) => (db.prepare("PRAGMA table_info(episodes)").all() as { name: string }[]).map((c) => c.name);

test("a new database starts at the latest schema", () => {
  const db = openDb(path());
  expect(version(db)).toBe(SCHEMA_VERSION);
  expect(columns(db)).toContain("cost_usd");
});

test("an older database is brought up to date without losing what it holds", () => {
  const file = path();
  // A version 1 database, as the first release wrote it, with a task in it.
  const old = new DatabaseSync(file);
  old.exec(SCHEMA);
  old.exec("PRAGMA user_version = 1");
  old.prepare("INSERT INTO episodes (id, repo, request, status, started_at) VALUES ('ep_old','dply','kept','shipped','2026-12-01T00:00:00Z')").run();
  old.close();

  const db = openDb(file);
  expect(version(db)).toBe(SCHEMA_VERSION);
  expect(columns(db)).toContain("cost_usd");
  const row = db.prepare("SELECT request, cost_usd FROM episodes WHERE id = 'ep_old'").get() as { request: string; cost_usd: number };
  expect(row).toEqual({ request: "kept", cost_usd: 0 });
});

test("migrating twice changes nothing the second time", () => {
  const db = openDb(path());
  expect(migrate(db)).toBe(0);
});

test("refuses a database written by a newer ox rather than corrupting it", () => {
  const file = path();
  const newer = new DatabaseSync(file);
  newer.exec(`PRAGMA user_version = ${SCHEMA_VERSION + 1}`);
  newer.close();
  expect(() => openDb(file)).toThrow("newer ox");
});
