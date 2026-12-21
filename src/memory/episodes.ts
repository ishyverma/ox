/** The record of every task, and what GitHub later said about it. */
import { newId, now, type Db } from "./db.js";

export type Status = "running" | "answered" | "shipped" | "failed" | "abandoned";
export type Verdict = "merged_clean" | "merged_edited" | "closed" | "reverted" | "open";

/** A task is work the owner asked for; a graduation is ox proposing its own notes for CLAUDE.md. */
export type EpisodeKind = "task" | "graduation";

export interface Episode {
  id: string;
  kind: EpisodeKind;
  repo: string;
  request: string;
  status: Status;
  branch?: string;
  prNumber?: number;
  prUrl?: string;
  summary?: string;
  error?: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  startedAt: string;
  endedAt?: string;
  verdict?: Verdict;
  /** The task that opened this conversation: every message of one chat thread shares it. */
  conversationId: string;
  /** Claude Code's session, so the next message in the conversation picks up where this left off. */
  sessionId?: string;
}

interface Row {
  id: string;
  kind?: EpisodeKind | null;
  repo: string;
  request: string;
  status: Status;
  branch: string | null;
  pr_number: number | null;
  pr_url: string | null;
  summary: string | null;
  error: string | null;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  started_at: string;
  ended_at: string | null;
  verdict?: Verdict | null;
  conversation_id?: string | null;
  session_id?: string | null;
}

const toEpisode = (row: Row): Episode => ({
  id: row.id,
  kind: row.kind ?? "task",
  repo: row.repo,
  request: row.request,
  status: row.status,
  ...(row.branch === null ? {} : { branch: row.branch }),
  ...(row.pr_number === null ? {} : { prNumber: row.pr_number }),
  ...(row.pr_url === null ? {} : { prUrl: row.pr_url }),
  ...(row.summary === null ? {} : { summary: row.summary }),
  ...(row.error === null ? {} : { error: row.error }),
  inputTokens: row.input_tokens,
  outputTokens: row.output_tokens,
  costUsd: row.cost_usd ?? 0,
  startedAt: row.started_at,
  ...(row.ended_at === null ? {} : { endedAt: row.ended_at }),
  ...(row.verdict === null || row.verdict === undefined ? {} : { verdict: row.verdict }),
  conversationId: row.conversation_id ?? row.id,
  ...(row.session_id ? { sessionId: row.session_id } : {}),
});

export interface Week {
  /** Monday of the week, YYYY-MM-DD. */
  week: string;
  clean: number;
  edited: number;
  rejected: number;
  tasks: number;
  cost: number;
  /** Merged of graded, or null with nothing graded yet. */
  mergeRate?: number | null;
  /** Merged untouched, of graded: the stricter measure of being right. */
  cleanRate?: number | null;
}

export class Episodes {
  constructor(private readonly db: Db) {}

  start(repo: string, request: string, kind: EpisodeKind = "task", conversationId?: string): Episode {
    const id = newId("ep");
    const at = now();
    const conversation = conversationId ?? id;
    this.db
      .prepare("INSERT INTO episodes (id, kind, repo, request, status, started_at, conversation_id) VALUES (?, ?, ?, ?, 'running', ?, ?)")
      .run(id, kind, repo, request, at, conversation);
    return { id, kind, repo, request, status: "running", inputTokens: 0, outputTokens: 0, costUsd: 0, startedAt: at, conversationId: conversation };
  }

  /** Claude Code's session for this task, for the next message to resume. */
  setSession(id: string, sessionId: string): void {
    this.db.prepare("UPDATE episodes SET session_id = ? WHERE id = ?").run(sessionId, id);
  }

  /** What the task thought, said and did on the way, as JSON, for the dashboard. */
  setTrace(id: string, trace: unknown): void {
    this.db.prepare("UPDATE episodes SET trace = ? WHERE id = ?").run(JSON.stringify(trace), id);
  }

  trace(id: string): unknown {
    const row = this.db.prepare("SELECT trace FROM episodes WHERE id = ?").get(id) as { trace: string | null } | undefined;
    if (!row?.trace) return undefined;
    try {
      return JSON.parse(row.trace) as unknown;
    } catch {
      return undefined;
    }
  }

  /** Every task in a conversation, oldest first. */
  conversation(conversationId: string): Episode[] {
    const rows = this.db
      .prepare(
        `SELECT e.*, o.verdict AS verdict FROM episodes e LEFT JOIN outcomes o ON o.episode_id = e.id
          WHERE e.conversation_id = ? OR (e.conversation_id IS NULL AND e.id = ?) ORDER BY e.started_at ASC, e.rowid ASC`,
      )
      .all(conversationId, conversationId) as unknown as Row[];
    return rows.map(toEpisode);
  }

  /**
   * Where a conversation stands: its newest task, with the last Claude Code
   * session and the last pull request filled in from earlier ones. A question
   * in between, or a failed push, must not make ox forget either.
   */
  standing(conversationId: string): Episode | undefined {
    const turns = this.conversation(conversationId);
    const last = turns.at(-1);
    if (!last) return undefined;
    const session = turns.findLast((turn) => turn.sessionId)?.sessionId;
    const shipped = turns.findLast((turn) => turn.prNumber !== undefined && turn.prUrl);
    return {
      ...last,
      ...(session ? { sessionId: session } : {}),
      ...(shipped ? { prNumber: shipped.prNumber!, prUrl: shipped.prUrl! } : {}),
    };
  }

  /** The newest task asked for in `channel` that opened or added to this pull request. */
  ofPullRequest(prUrl: string, channel: string): Episode | undefined {
    const row = this.db
      .prepare(
        `SELECT e.id AS id FROM episodes e JOIN threads t ON t.episode_id = e.id
          WHERE e.pr_url = ? AND t.channel = ? ORDER BY e.started_at DESC, e.rowid DESC LIMIT 1`,
      )
      .get(prUrl, channel) as { id: string } | undefined;
    return row ? this.get(row.id) : undefined;
  }

  /** The newest task tied to a chat, whatever message it came from. */
  latestInChat(channel: string, chat: string): Episode | undefined {
    const row = this.db
      .prepare(
        `SELECT e.id AS id FROM threads t JOIN episodes e ON e.id = t.episode_id
          WHERE t.channel = ? AND t.chat = ? ORDER BY e.started_at DESC, e.rowid DESC LIMIT 1`,
      )
      .get(channel, chat) as { id: string } | undefined;
    return row ? this.get(row.id) : undefined;
  }

  finish(
    id: string,
    patch: { status: Status; summary?: string; error?: string; prNumber?: number; prUrl?: string; branch?: string; inputTokens?: number; outputTokens?: number; costUsd?: number },
  ): void {
    this.db
      .prepare(
        `UPDATE episodes
            SET status = ?, summary = ?, error = ?, pr_number = ?, pr_url = ?, branch = ?,
                input_tokens = ?, output_tokens = ?, cost_usd = ?, ended_at = ?
          WHERE id = ?`,
      )
      .run(
        patch.status,
        patch.summary ?? null,
        patch.error ?? null,
        patch.prNumber ?? null,
        patch.prUrl ?? null,
        patch.branch ?? null,
        patch.inputTokens ?? 0,
        patch.outputTokens ?? 0,
        patch.costUsd ?? 0,
        now(),
        id,
      );
  }

  /**
   * Marks every task still `running` as failed. Called at startup, when nothing
   * can genuinely be running: anything left in that state was cut off by a
   * crash or a kill, and would otherwise sit on the dashboard for ever.
   */
  reapOrphans(): number {
    const result = this.db
      .prepare("UPDATE episodes SET status = 'failed', error = 'ox stopped while this was running', ended_at = ? WHERE status = 'running'")
      .run(now());
    return Number(result.changes);
  }

  get(id: string): Episode | undefined {
    const row = this.db
      .prepare("SELECT e.*, o.verdict AS verdict FROM episodes e LEFT JOIN outcomes o ON o.episode_id = e.id WHERE e.id = ?")
      .get(id) as unknown as Row | undefined;
    return row ? toEpisode(row) : undefined;
  }

  recent(limit = 50, repo?: string): Episode[] {
    const sql = `SELECT e.*, o.verdict AS verdict
                   FROM episodes e LEFT JOIN outcomes o ON o.episode_id = e.id
                  ${repo ? "WHERE e.repo = ?" : ""}
                  ORDER BY e.started_at DESC LIMIT ?`;
    const rows = (repo ? this.db.prepare(sql).all(repo, limit) : this.db.prepare(sql).all(limit)) as unknown as Row[];
    return rows.map(toEpisode);
  }

  /** Shipped pull requests whose fate is not yet settled. */
  awaitingVerdict(): Episode[] {
    const rows = this.db
      .prepare(
        `SELECT e.*, o.verdict AS verdict
           FROM episodes e LEFT JOIN outcomes o ON o.episode_id = e.id
          WHERE e.status = 'shipped' AND e.pr_number IS NOT NULL
            AND (o.verdict IS NULL OR o.verdict = 'open')
          ORDER BY e.started_at DESC LIMIT 50`,
      )
      .all() as unknown as Row[];
    return rows.map(toEpisode);
  }

  recordVerdict(episodeId: string, verdict: Verdict, humanDiff?: string): void {
    this.db
      .prepare(
        `INSERT INTO outcomes (episode_id, verdict, human_diff, checked_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (episode_id) DO UPDATE SET verdict = excluded.verdict, human_diff = excluded.human_diff, checked_at = excluded.checked_at`,
      )
      .run(episodeId, verdict, humanDiff ?? null, now());
  }

  /**
   * The most recent times a human corrected ox's work in this repository,
   * newest first. These go into the next task's briefing: the cheapest way to
   * learn from a correction is to be shown it.
   */
  recentCorrections(repo: string, limit = 3): { request: string; diff: string; at: string }[] {
    return this.db
      .prepare(
        `SELECT e.request AS request, o.human_diff AS diff, o.checked_at AS at
           FROM outcomes o JOIN episodes e ON e.id = o.episode_id
          WHERE e.kind = 'task' AND e.repo = ? AND o.verdict = 'merged_edited' AND o.human_diff IS NOT NULL AND o.human_diff <> ''
          ORDER BY o.checked_at DESC LIMIT ?`,
      )
      .all(repo, limit) as unknown as { request: string; diff: string; at: string }[];
  }

  /** Records that a chat message belongs to a task, so a reply to it can continue the task. */
  link(channel: string, chat: string, message: string, episodeId: string): void {
    this.db
      .prepare("INSERT OR REPLACE INTO threads (channel, chat, message, episode_id) VALUES (?, ?, ?, ?)")
      .run(channel, chat, message, episodeId);
  }

  /** The task a replied-to message belongs to, if ox sent it or was sent it. */
  byMessage(channel: string, chat: string, message: string): Episode | undefined {
    const row = this.db
      .prepare("SELECT episode_id AS id FROM threads WHERE channel = ? AND chat = ? AND message = ?")
      .get(channel, chat, message) as { id: string } | undefined;
    return row ? this.get(row.id) : undefined;
  }

  /** Where a task was asked from: the chat app of the first message tied to it. */
  channelOf(episodeId: string): string | undefined {
    const row = this.db.prepare("SELECT channel FROM threads WHERE episode_id = ? LIMIT 1").get(episodeId) as { channel: string } | undefined;
    return row?.channel;
  }

  /** What the owner changed before merging this task's pull request, if they did. */
  correctionOf(episodeId: string): string | undefined {
    const row = this.db.prepare("SELECT human_diff AS diff FROM outcomes WHERE episode_id = ?").get(episodeId) as { diff: string | null } | undefined;
    return row?.diff || undefined;
  }

  /** Dollars spent on tasks started since a moment: what a daily cap checks. */
  spentSince(iso: string): number {
    const row = this.db.prepare("SELECT COALESCE(SUM(cost_usd), 0) AS spent FROM episodes WHERE started_at >= ?").get(iso) as { spent: number };
    return row.spent;
  }

  /**
   * Graded work per week: the learning curve. If the memory layer is doing its
   * job, the clean-merge share rises and the closed share falls. If it doesn't,
   * this is where that shows — which is the point of drawing it.
   */
  curve(repo?: string, weeks = 12): Week[] {
    // Back six days, then forward to Monday: a Monday stays put. The obvious
    // 'weekday 1', '-7 days' sends every Monday into the week before.
    const sql = `SELECT date(e.started_at, '-6 days', 'weekday 1')                         AS week,
                        SUM(CASE WHEN o.verdict = 'merged_clean' THEN 1 ELSE 0 END)        AS clean,
                        SUM(CASE WHEN o.verdict = 'merged_edited' THEN 1 ELSE 0 END)       AS edited,
                        SUM(CASE WHEN o.verdict IN ('closed','reverted') THEN 1 ELSE 0 END) AS rejected,
                        COUNT(*)                                                            AS tasks,
                        COALESCE(SUM(e.cost_usd), 0)                                        AS cost
                   FROM episodes e LEFT JOIN outcomes o ON o.episode_id = e.id
                  WHERE e.kind = 'task' ${repo ? "AND e.repo = ?" : ""}
                  GROUP BY week ORDER BY week DESC LIMIT ?`;
    const rows = (repo ? this.db.prepare(sql).all(repo, weeks) : this.db.prepare(sql).all(weeks)) as unknown as Week[];
    return rows.reverse().map((row) => {
      const graded = row.clean + row.edited + row.rejected;
      return { ...row, mergeRate: graded === 0 ? null : (row.clean + row.edited) / graded, cleanRate: graded === 0 ? null : row.clean / graded };
    });
  }

  /** The numbers the dashboard leads with. */
  stats(repo?: string): {
    total: number;
    shipped: number;
    merged: number;
    asked: number;
    failed: number;
    inputTokens: number;
    outputTokens: number;
    costUsd: number;
  } {
    // Graduations are ox grading itself; counting them would flatter the rate.
    const where = repo ? "WHERE e.kind = 'task' AND e.repo = ?" : "WHERE e.kind = 'task'";
    const sql = `SELECT
        COUNT(*)                                                            AS total,
        SUM(CASE WHEN e.status = 'shipped' THEN 1 ELSE 0 END)               AS shipped,
        SUM(CASE WHEN o.verdict IN ('merged_clean','merged_edited') THEN 1 ELSE 0 END) AS merged,
        SUM(CASE WHEN e.status = 'answered' THEN 1 ELSE 0 END)              AS asked,
        SUM(CASE WHEN e.status = 'failed' THEN 1 ELSE 0 END)                AS failed,
        COALESCE(SUM(e.input_tokens), 0)                                    AS input_tokens,
        COALESCE(SUM(e.output_tokens), 0)                                   AS output_tokens,
        COALESCE(SUM(e.cost_usd), 0)                                        AS cost_usd
      FROM episodes e LEFT JOIN outcomes o ON o.episode_id = e.id ${where}`;
    const row = (repo ? this.db.prepare(sql).get(repo) : this.db.prepare(sql).get()) as unknown as Record<string, number | null>;
    return {
      total: row.total ?? 0,
      shipped: row.shipped ?? 0,
      merged: row.merged ?? 0,
      asked: row.asked ?? 0,
      failed: row.failed ?? 0,
      inputTokens: row.input_tokens ?? 0,
      outputTokens: row.output_tokens ?? 0,
      costUsd: row.cost_usd ?? 0,
    };
  }
}
