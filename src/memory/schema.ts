/**
 * The store behind everything ox knows.
 *
 * SQLite through Node's built-in `node:sqlite`: no dependency, no server, one
 * file you can copy and open with the sqlite3 CLI. Written to survive a move to
 * Postgres — no AUTOINCREMENT, no SQLite-only types, timestamps as ISO-8601
 * text — because the trigger for that is two machines needing the same state,
 * and it may come.
 */


export const SCHEMA = `
-- Every task ox has been given. Append-only: this is the raw record.
CREATE TABLE IF NOT EXISTS episodes (
  id            TEXT PRIMARY KEY,
  repo          TEXT NOT NULL,
  request       TEXT NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('running','answered','shipped','failed','abandoned')),
  branch        TEXT,
  pr_number     INTEGER,
  pr_url        TEXT,
  summary       TEXT,
  error         TEXT,
  input_tokens  INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  started_at    TEXT NOT NULL,
  ended_at      TEXT
);
CREATE INDEX IF NOT EXISTS episodes_repo_time ON episodes (repo, started_at DESC);

-- What happened to the pull request. This is the signal that makes ox improve:
-- GitHub grades the work for free, and most agents never read the grade.
CREATE TABLE IF NOT EXISTS outcomes (
  episode_id   TEXT PRIMARY KEY REFERENCES episodes (id),
  verdict      TEXT NOT NULL CHECK (verdict IN ('merged_clean','merged_edited','closed','reverted','open')),
  -- When a human edited before merging, their diff is the correction. It is the
  -- most valuable thing in this database.
  human_diff   TEXT,
  checked_at   TEXT NOT NULL
);

-- What ox believes about a repository. One row per fact, small and separate so
-- a wrong one can be retired without taking its neighbours with it.
CREATE TABLE IF NOT EXISTS memories (
  id            TEXT PRIMARY KEY,
  repo          TEXT NOT NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('command','layout','convention','rule','mistake','playbook')),
  subject       TEXT NOT NULL,
  body          TEXT NOT NULL,
  -- Which episode taught this. A memory with no provenance cannot be judged.
  source_id     TEXT REFERENCES episodes (id),
  -- Times it was retrieved into a task that then succeeded, and that then failed.
  helped        INTEGER NOT NULL DEFAULT 0,
  hurt          INTEGER NOT NULL DEFAULT 0,
  -- Retired rather than deleted, so the record of being wrong survives.
  retired_at    TEXT,
  retired_cause TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS memories_repo ON memories (repo, retired_at);

-- Full-text index over live memories. Porter stemming so "tests" finds "test".
CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5 (
  subject,
  body,
  content = 'memories',
  content_rowid = 'rowid',
  tokenize = 'porter unicode61'
);

-- Keep the index in step with the table. Doing this in SQL rather than in
-- application code means it cannot drift when a write path is added later.
CREATE TRIGGER IF NOT EXISTS memories_ai AFTER INSERT ON memories BEGIN
  INSERT INTO memories_fts (rowid, subject, body) VALUES (new.rowid, new.subject, new.body);
END;
CREATE TRIGGER IF NOT EXISTS memories_ad AFTER DELETE ON memories BEGIN
  INSERT INTO memories_fts (memories_fts, rowid, subject, body) VALUES ('delete', old.rowid, old.subject, old.body);
END;
CREATE TRIGGER IF NOT EXISTS memories_au AFTER UPDATE ON memories BEGIN
  INSERT INTO memories_fts (memories_fts, rowid, subject, body) VALUES ('delete', old.rowid, old.subject, old.body);
  INSERT INTO memories_fts (rowid, subject, body) VALUES (new.rowid, new.subject, new.body);
END;

-- Which memories were put in front of the model for a task, so a later outcome
-- can credit or blame the right ones.
CREATE TABLE IF NOT EXISTS recalls (
  episode_id TEXT NOT NULL REFERENCES episodes (id),
  memory_id  TEXT NOT NULL REFERENCES memories (id),
  rank       INTEGER NOT NULL,
  PRIMARY KEY (episode_id, memory_id)
);

-- Chat bookkeeping: which Telegram message belongs to which task.
CREATE TABLE IF NOT EXISTS threads (
  chat_id    TEXT NOT NULL,
  message_id INTEGER NOT NULL,
  episode_id TEXT NOT NULL REFERENCES episodes (id),
  PRIMARY KEY (chat_id, message_id)
);
CREATE INDEX IF NOT EXISTS threads_episode ON threads (episode_id);
`;

/**
 * Changes after the first schema, applied in order to any database older than
 * them. Never edit one that has shipped: add another. A database someone has
 * been feeding for months is worth more than a tidy migration list.
 */
export const MIGRATIONS: readonly { version: number; why: string; sql: string }[] = [
  {
    version: 2,
    why: "record what each task cost, so a daily cap can be enforced",
    sql: "ALTER TABLE episodes ADD COLUMN cost_usd REAL NOT NULL DEFAULT 0",
  },
  {
    version: 3,
    why: "let a proved note graduate into the repository's CLAUDE.md, and tell that pull request apart from task work",
    sql: `ALTER TABLE episodes ADD COLUMN kind TEXT NOT NULL DEFAULT 'task';
          ALTER TABLE memories ADD COLUMN graduated_pr INTEGER;`,
  },
  {
    version: 4,
    why: "remember which chat message belongs to which task, with ids stored as text",
    // Rebuilt rather than altered: nothing has ever written to it, and its
    // integer message id would corrupt Discord's 19-digit ids, which are past
    // what a JavaScript number holds exactly.
    sql: `DROP TABLE IF EXISTS threads;
          CREATE TABLE threads (
            channel    TEXT NOT NULL,
            chat       TEXT NOT NULL,
            message    TEXT NOT NULL,
            episode_id TEXT NOT NULL REFERENCES episodes (id),
            PRIMARY KEY (channel, chat, message)
          );
          CREATE INDEX IF NOT EXISTS threads_episode ON threads (episode_id);`,
  },
  {
    version: 5,
    why: "keep a chat's messages together as one conversation, resume Claude Code's session, and keep each task's trace for the dashboard",
    sql: `ALTER TABLE episodes ADD COLUMN conversation_id TEXT;
          ALTER TABLE episodes ADD COLUMN session_id TEXT;
          ALTER TABLE episodes ADD COLUMN trace TEXT;
          UPDATE episodes SET conversation_id = id WHERE conversation_id IS NULL;
          CREATE INDEX IF NOT EXISTS episodes_conversation ON episodes (conversation_id, started_at);`,
  },
];

export const SCHEMA_VERSION = MIGRATIONS.reduce((latest, step) => Math.max(latest, step.version), 1);
