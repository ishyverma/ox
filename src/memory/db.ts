/** Opening the database, and the few settings that matter for a local daemon. */
import { DatabaseSync } from "node:sqlite";
import { MIGRATIONS, SCHEMA, SCHEMA_VERSION } from "./schema.js";

export type Db = DatabaseSync;

export function openDb(path: string): Db {
  const db = new DatabaseSync(path);
  // WAL lets the dashboard read while a task writes, which is the whole point
  // of having a dashboard you can watch during a run.
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA foreign_keys = ON");
  // Durable enough for a local tool, and far faster than FULL on a laptop SSD.
  db.exec("PRAGMA synchronous = NORMAL");
  db.exec("PRAGMA busy_timeout = 5000");
  db.exec(SCHEMA);
  migrate(db, path);
  return db;
}

/**
 * Brings an older database up to date. The base schema is version 1; a file
 * with no version yet has just been created by it, or predates versioning,
 * and is treated the same way.
 */
export function migrate(db: Db, path = "the database"): number {
  const found = (db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
  if (found > SCHEMA_VERSION) {
    throw new Error(`${path} was written by a newer ox (schema ${found}, this build knows ${SCHEMA_VERSION}). Upgrade ox rather than lose what it knows.`);
  }
  let current = Math.max(found, 1);
  let applied = 0;
  for (const step of [...MIGRATIONS].sort((a, b) => a.version - b.version)) {
    if (step.version <= current) continue;
    transact(db, () => {
      db.exec(step.sql);
      db.exec(`PRAGMA user_version = ${step.version}`);
    });
    current = step.version;
    applied += 1;
  }
  if (found === 0 && applied === 0) db.exec(`PRAGMA user_version = ${current}`);
  return applied;
}

/** Runs the work in a transaction, rolling back if it throws. */
export function transact<T>(db: Db, work: () => T): T {
  db.exec("BEGIN");
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export const now = (): string => new Date().toISOString();

/** Short, sortable, readable in a URL and in a log line. */
export function newId(prefix: string): string {
  const stamp = Date.now().toString(36);
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${stamp}${random}`;
}
