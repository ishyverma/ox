/**
 * What ox knows, and how it decides what to show the model.
 *
 * Retrieval is the hard half. A store that returns everything it has is the
 * same as having no memory: the model drowns and the useful note is buried.
 * So recall ranks, caps, and prefers what has been proved.
 */
import { newId, now, transact, type Db } from "./db.js";

export type Kind = "command" | "layout" | "convention" | "rule" | "mistake" | "playbook";

export interface Memory {
  id: string;
  repo: string;
  kind: Kind;
  subject: string;
  body: string;
  sourceId?: string;
  helped: number;
  hurt: number;
  retiredAt?: string;
  retiredCause?: string;
  /**
   * The pull request that proposed this note for CLAUDE.md. Negative when the
   * owner closed it: they would rather ox kept it, so it is not proposed again.
   */
  graduatedPr?: number;
  createdAt: string;
  updatedAt: string;
}

export interface Scored extends Memory {
  /** Higher is better. Only meaningful within one recall. */
  score: number;
}

/** Followed by this many clean merges, and no rejections, and a note may graduate. */
export const GRADUATE_AFTER = 3;

/** How many notes a task is allowed to start with, in priority order. */
export const RECALL_LIMIT = 12;

interface Row {
  id: string;
  repo: string;
  kind: Kind;
  subject: string;
  body: string;
  source_id: string | null;
  helped: number;
  hurt: number;
  retired_at: string | null;
  retired_cause: string | null;
  graduated_pr?: number | null;
  created_at: string;
  updated_at: string;
}

const toMemory = (row: Row): Memory => ({
  id: row.id,
  repo: row.repo,
  kind: row.kind,
  subject: row.subject,
  body: row.body,
  ...(row.source_id === null ? {} : { sourceId: row.source_id }),
  helped: row.helped,
  hurt: row.hurt,
  ...(row.retired_at === null ? {} : { retiredAt: row.retired_at }),
  ...(row.retired_cause === null ? {} : { retiredCause: row.retired_cause }),
  ...(row.graduated_pr === null || row.graduated_pr === undefined ? {} : { graduatedPr: row.graduated_pr }),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

/**
 * FTS5 treats a lot of punctuation as syntax, so a task typed by a human is
 * turned into a plain OR of its words rather than passed through.
 */
export function toQuery(text: string): string {
  const words = text
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((word) => word.length > 2 && !STOP.has(word))
    .slice(0, 24);
  return [...new Set(words)].map((word) => `"${word}"`).join(" OR ");
}

const STOP = new Set([
  "the", "and", "for", "with", "that", "this", "from", "into", "can", "you", "its",
  "are", "was", "has", "have", "but", "not", "all", "any", "out", "use", "using",
  "please", "make", "should", "would", "could", "when", "what", "why", "how",
]);

export class MemoryStore {
  constructor(private readonly db: Db) {}

  /** Writes a note, or updates the one that already covers the same subject. */
  save(input: { repo: string; kind: Kind; subject: string; body: string; sourceId?: string }): Memory {
    return transact(this.db, () => {
      const existing = this.db
        .prepare("SELECT * FROM memories WHERE repo = ? AND kind = ? AND lower(subject) = lower(?) AND retired_at IS NULL")
        .get(input.repo, input.kind, input.subject) as Row | undefined;

      if (existing) {
        this.db
          .prepare("UPDATE memories SET body = ?, updated_at = ?, source_id = COALESCE(?, source_id) WHERE id = ?")
          .run(input.body, now(), input.sourceId ?? null, existing.id);
        return toMemory({ ...existing, body: input.body, updated_at: now() });
      }

      const id = newId("mem");
      const at = now();
      this.db
        .prepare(
          `INSERT INTO memories (id, repo, kind, subject, body, source_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(id, input.repo, input.kind, input.subject, input.body, input.sourceId ?? null, at, at);
      return {
        id,
        repo: input.repo,
        kind: input.kind,
        subject: input.subject,
        body: input.body,
        ...(input.sourceId === undefined ? {} : { sourceId: input.sourceId }),
        helped: 0,
        hurt: 0,
        createdAt: at,
        updatedAt: at,
      };
    });
  }

  /**
   * The notes most likely to help with this task.
   *
   * Text match decides relevance; the rest decides trust. A rule the owner gave
   * outranks a convention ox guessed at, and a note that has been followed by
   * failures is pushed down even when it matches well — a confidently wrong
   * memory does more damage than a missing one.
   */
  recall(repo: string, task: string, limit = RECALL_LIMIT): Scored[] {
    const query = toQuery(task);
    const matched = new Map<string, number>();
    if (query.length > 0) {
      const rows = this.db
        .prepare(
          `SELECT m.id AS id, bm25(memories_fts, 2.0, 1.0) AS rank
             FROM memories_fts
             JOIN memories m ON m.rowid = memories_fts.rowid
            WHERE memories_fts MATCH ? AND m.repo = ? AND m.retired_at IS NULL
            ORDER BY rank
            LIMIT 60`,
        )
        .all(query, repo) as { id: string; rank: number }[];
      // bm25 returns negative numbers, better matches more negative.
      for (const row of rows) matched.set(row.id, -row.rank);
    }

    // Rules and mistakes are always in scope: "never touch this file" has to
    // apply to the task that never thought to mention the file.
    const always = this.db
      .prepare("SELECT * FROM memories WHERE repo = ? AND retired_at IS NULL AND kind IN ('rule','mistake')")
      .all(repo) as unknown as Row[];

    const byId = new Map<string, Row>();
    for (const row of always) byId.set(row.id, row);
    if (matched.size > 0) {
      const ids = [...matched.keys()];
      const rows = this.db
        .prepare(`SELECT * FROM memories WHERE id IN (${ids.map(() => "?").join(",")})`)
        .all(...ids) as unknown as Row[];
      for (const row of rows) byId.set(row.id, row);
    }

    const scored = [...byId.values()].map((row) => {
      const memory = toMemory(row);
      return { ...memory, score: score(memory, matched.get(row.id) ?? 0) };
    });
    return scored.sort((a, b) => b.score - a.score).slice(0, limit);
  }

  /** Records which notes a task saw, so its outcome can credit the right ones. */
  noteRecall(episodeId: string, memories: readonly { id: string }[]): void {
    transact(this.db, () => {
      const insert = this.db.prepare("INSERT OR REPLACE INTO recalls (episode_id, memory_id, rank) VALUES (?, ?, ?)");
      memories.forEach((memory, index) => insert.run(episodeId, memory.id, index));
    });
  }

  /** Credits or blames every note a task saw, once its outcome is known. */
  settle(episodeId: string, helped: boolean): void {
    const column = helped ? "helped" : "hurt";
    this.db
      .prepare(
        `UPDATE memories SET ${column} = ${column} + 1, updated_at = ?
          WHERE id IN (SELECT memory_id FROM recalls WHERE episode_id = ?)`,
      )
      .run(now(), episodeId);
  }

  /** Retires a note rather than deleting it: being wrong is worth remembering. */
  retire(id: string, cause: string): void {
    this.db.prepare("UPDATE memories SET retired_at = ?, retired_cause = ?, updated_at = ? WHERE id = ?").run(now(), cause, now(), id);
  }

  /**
   * Notes that have earned a place in the repository's own instructions:
   * followed by enough merged work, never by a rejected one, and not proposed
   * before. Playbooks stay with ox — they are procedure, not policy.
   */
  graduationCandidates(repo: string, minHelped = GRADUATE_AFTER): Memory[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM memories
          WHERE repo = ? AND retired_at IS NULL AND graduated_pr IS NULL
            AND hurt = 0 AND helped >= ? AND kind <> 'playbook'
          ORDER BY kind, subject`,
      )
      .all(repo, minHelped) as unknown as Row[];
    return rows.map(toMemory);
  }

  markGraduated(ids: readonly string[], pr: number): void {
    const update = this.db.prepare("UPDATE memories SET graduated_pr = ?, updated_at = ? WHERE id = ?");
    transact(this.db, () => ids.forEach((id) => update.run(pr, now(), id)));
  }

  /** The notes a given task or graduation was handed. */
  recalledBy(episodeId: string): Memory[] {
    const rows = this.db
      .prepare("SELECT m.* FROM memories m JOIN recalls r ON r.memory_id = m.id WHERE r.episode_id = ? ORDER BY r.rank")
      .all(episodeId) as unknown as Row[];
    return rows.map(toMemory);
  }

  list(repo?: string, includeRetired = false): Memory[] {
    const where = [repo ? "repo = ?" : "", includeRetired ? "" : "retired_at IS NULL"].filter(Boolean).join(" AND ");
    const sql = `SELECT * FROM memories ${where ? `WHERE ${where}` : ""} ORDER BY updated_at DESC`;
    const rows = (repo ? this.db.prepare(sql).all(repo) : this.db.prepare(sql).all()) as unknown as Row[];
    return rows.map(toMemory);
  }

  get(id: string): Memory | undefined {
    const row = this.db.prepare("SELECT * FROM memories WHERE id = ?").get(id) as Row | undefined;
    return row ? toMemory(row) : undefined;
  }
}

/** A rule the owner stated is worth more than something ox inferred. */
export const WEIGHT: Record<Kind, number> = {
  rule: 3,
  mistake: 2.5,
  command: 2,
  playbook: 1.5,
  convention: 1,
  layout: 1,
};

/** Relevance comes from the text; trust comes from the record. */
export function score(memory: Memory, textMatch: number, at = Date.now()): number {
  // Being wrong costs more than being right earns: a note that preceded
  // failures should fall behind one that has simply never been tested.
  const proven = memory.helped - 2 * memory.hurt;
  const days = (at - Date.parse(memory.updatedAt)) / (1000 * 60 * 60 * 24);
  const staleness = Math.min(Math.max(days, 0) / 90, 1); // untouched for a quarter: suspect

  return WEIGHT[memory.kind] * (1 + textMatch) + proven * 0.5 - staleness;
}
