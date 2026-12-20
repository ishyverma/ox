import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import type { GitHub } from "../src/github.js";
import { openDb } from "../src/memory/db.js";
import { Episodes } from "../src/memory/episodes.js";
import { helpedBy, RETIRE_AFTER, sweep, verdictOf } from "../src/memory/learn.js";
import { MemoryStore } from "../src/memory/store.js";
import { briefing } from "../src/agent.js";
import { GitHub as RealGitHub } from "../src/github.js";

const fresh = () => {
  const db = openDb(join(mkdtempSync(join(tmpdir(), "ox-learn-")), "ox.db"));
  return { episodes: new Episodes(db), memories: new MemoryStore(db) };
};

const repos = { dply: "https://github.com/ishyverma/dply" };

test("reads the grade from the pull request's state and the human commits on it", () => {
  // Any commit a human pushed before the merge is a correction.
  expect(verdictOf("merged", 0)).toBe("merged_clean");
  expect(verdictOf("merged", 2)).toBe("merged_edited");
  expect(verdictOf("closed", 0)).toBe("closed");
  expect(verdictOf("open", 0)).toBe("open");
});

test("a merge after human edits counts neither way", () => {
  expect(helpedBy("merged_clean")).toBe(true);
  expect(helpedBy("closed")).toBe(false);
  expect(helpedBy("reverted")).toBe(false);
  // Useful enough to merge, wrong enough to need fixing. Counting it either
  // way would teach a lie.
  expect(helpedBy("merged_edited")).toBeUndefined();
  expect(helpedBy("open")).toBeUndefined();
});

test("a merged pull request credits the notes that task used", async () => {
  const { episodes, memories } = fresh();
  const note = memories.save({ repo: "dply", kind: "command", subject: "tests", body: "pnpm test" });
  const episode = episodes.start("dply", "fix the test");
  episodes.finish(episode.id, { status: "shipped", prNumber: 7, prUrl: "x" });
  memories.noteRecall(episode.id, [note]);

  const github = { pullState: vi.fn(async () => ({ state: "merged" as const, theirs: 0 })) } as unknown as GitHub;
  const swept = await sweep(github, episodes, memories, repos);

  expect(swept.settled).toEqual([{ episodeId: episode.id, verdict: "merged_clean" }]);
  expect(memories.get(note.id)?.helped).toBe(1);
  expect(episodes.get(episode.id)?.verdict).toBe("merged_clean");
});

test("a closed pull request blames them", async () => {
  const { episodes, memories } = fresh();
  const note = memories.save({ repo: "dply", kind: "convention", subject: "style", body: "wrong guess" });
  const episode = episodes.start("dply", "do a thing");
  episodes.finish(episode.id, { status: "shipped", prNumber: 8 });
  memories.noteRecall(episode.id, [note]);

  const github = { pullState: vi.fn(async () => ({ state: "closed" as const, theirs: 0 })) } as unknown as GitHub;
  await sweep(github, episodes, memories, repos);
  expect(memories.get(note.id)?.hurt).toBe(1);
});

test("a note that keeps being wrong is retired, not deleted", async () => {
  const { episodes, memories } = fresh();
  const note = memories.save({ repo: "dply", kind: "convention", subject: "style", body: "wrong guess" });
  const github = { pullState: vi.fn(async () => ({ state: "closed" as const, theirs: 0 })) } as unknown as GitHub;

  for (let i = 0; i < RETIRE_AFTER; i++) {
    const episode = episodes.start("dply", `attempt ${i}`);
    episodes.finish(episode.id, { status: "shipped", prNumber: 100 + i });
    memories.noteRecall(episode.id, [note]);
    await sweep(github, episodes, memories, repos);
  }

  expect(memories.get(note.id)?.retiredAt).toBeDefined();
  expect(memories.recall("dply", "style")).toEqual([]);
  // Kept, because having been wrong is worth remembering.
  expect(memories.list("dply", true)).toHaveLength(1);
});

test("a pull request still open settles nothing", async () => {
  const { episodes, memories } = fresh();
  const note = memories.save({ repo: "dply", kind: "command", subject: "tests", body: "pnpm test" });
  const episode = episodes.start("dply", "x");
  episodes.finish(episode.id, { status: "shipped", prNumber: 9 });
  memories.noteRecall(episode.id, [note]);

  const github = { pullState: vi.fn(async () => ({ state: "open" as const, theirs: 0 })) } as unknown as GitHub;
  const swept = await sweep(github, episodes, memories, repos);
  expect(swept.settled).toEqual([]);
  expect(memories.get(note.id)?.helped).toBe(0);
  // Still on the list, so the next sweep checks it again.
  expect(episodes.awaitingVerdict()).toHaveLength(1);
});

test("a pull request that cannot be read is retried later, not guessed at", async () => {
  const { episodes, memories } = fresh();
  const episode = episodes.start("dply", "x");
  episodes.finish(episode.id, { status: "shipped", prNumber: 10 });

  const github = { pullState: vi.fn(async () => { throw new Error("404"); }) } as unknown as GitHub;
  const swept = await sweep(github, episodes, memories, repos);
  expect(swept.settled).toEqual([]);
  expect(episodes.get(episode.id)?.verdict).toBeUndefined();
  expect(episodes.awaitingVerdict()).toHaveLength(1);
});

test("tasks cut off by a crash are marked failed at the next start", () => {
  const { episodes } = fresh();
  const cut = episodes.start("dply", "was running when the laptop slept");
  const done = episodes.start("dply", "finished");
  episodes.finish(done.id, { status: "shipped", prNumber: 1 });

  expect(episodes.reapOrphans()).toBe(1);
  expect(episodes.get(cut.id)?.status).toBe("failed");
  expect(episodes.get(cut.id)?.error).toContain("stopped while this was running");
  // Finished work is left alone.
  expect(episodes.get(done.id)?.status).toBe("shipped");
  expect(episodes.reapOrphans()).toBe(0);
});

test("a merge after human edits keeps the human's diff, and the next task sees it", async () => {
  const { episodes, memories } = fresh();
  const episode = episodes.start("dply", "fix the plural in the cron error");
  episodes.finish(episode.id, { status: "shipped", prNumber: 11 });

  const github = {
    pullState: vi.fn(async () => ({ state: "merged" as const, theirs: 1 })),
    correctionDiff: vi.fn(async () => "--- src/cron.ts\n-  part\n+  parts"),
  } as unknown as GitHub;
  await sweep(github, episodes, memories, repos);

  expect(episodes.get(episode.id)?.verdict).toBe("merged_edited");
  const corrections = episodes.recentCorrections("dply");
  expect(corrections).toHaveLength(1);
  expect(corrections[0]?.diff).toContain("src/cron.ts");
  // Another repository never sees it.
  expect(episodes.recentCorrections("other")).toEqual([]);

  const told = briefing("dply", [], corrections);
  expect(told).toContain("The owner recently had to fix your work");
  expect(told).toContain("fix the plural in the cron error");
  expect(told).toContain("src/cron.ts");
});

test("failing to fetch the correction still records the verdict", async () => {
  const { episodes, memories } = fresh();
  const episode = episodes.start("dply", "x");
  episodes.finish(episode.id, { status: "shipped", prNumber: 12 });
  const github = {
    pullState: vi.fn(async () => ({ state: "merged" as const, theirs: 2 })),
    correctionDiff: vi.fn(async () => { throw new Error("rate limited"); }),
  } as unknown as GitHub;
  await sweep(github, episodes, memories, repos);
  expect(episodes.get(episode.id)?.verdict).toBe("merged_edited");
  expect(episodes.recentCorrections("dply")).toEqual([]);
});

test("the correction is only what came after ox's own commit", async () => {
  const calls: string[] = [];
  const fetchImpl = vi.fn(async (url: string | URL) => {
    const path = String(url).replace("https://api.github.com", "");
    calls.push(path);
    if (path.includes("/pulls/5/commits")) {
      return Response.json([
        { sha: "ox111", commit: { message: "ox: fix plural" } },
        { sha: "me222", commit: { message: "use the existing helper\n\nlonger body" } },
      ]);
    }
    if (path.endsWith("/commits/me222")) {
      return Response.json({ files: [{ filename: "src/cron.ts", patch: "-a\n+b" }] });
    }
    return Response.json({ files: [{ filename: "SHOULD-NOT-APPEAR", patch: "x" }] });
  }) as unknown as typeof fetch;

  const diff = await new RealGitHub("t", fetchImpl).correctionDiff("me/dply", 5);
  expect(diff).toContain("# use the existing helper");
  expect(diff).toContain("--- src/cron.ts");
  expect(diff).not.toContain("SHOULD-NOT-APPEAR");
  expect(calls.some((path) => path.endsWith("/commits/ox111"))).toBe(false);
});

test("ox's own follow-up commits are not mistaken for a human's correction", async () => {
  const fetchImpl = vi.fn(async (url: string | URL) => {
    const path = String(url).replace("https://api.github.com", "");
    if (path.endsWith("/pulls/6")) return Response.json({ state: "closed", merged: true, commits: 3 });
    if (path.includes("/pulls/6/commits")) {
      return Response.json([
        { sha: "a", commit: { message: "fix plural" } },
        { sha: "b", commit: { message: "also the tests\n\nPushed-by: ox" } },
        { sha: "c", commit: { message: "tidy" } },
      ]);
    }
    return Response.json({ files: [] });
  }) as unknown as typeof fetch;
  // Three commits, one of them a human's: edited, not clean, and not two edits.
  expect(await new RealGitHub("t", fetchImpl).pullState("me/dply", 6)).toEqual({ state: "merged", theirs: 1 });
});

test("draws the learning curve week by week from graded work", () => {
  const db = openDb(join(mkdtempSync(join(tmpdir(), "ox-curve-")), "ox.db"));
  const episodes = new Episodes(db);
  const add = (id: string, startedAt: string, verdict: string | null, cost = 0.1) => {
    db.prepare("INSERT INTO episodes (id, repo, request, status, cost_usd, started_at) VALUES (?, 'dply', 't', 'shipped', ?, ?)").run(id, cost, startedAt);
    if (verdict) db.prepare("INSERT INTO outcomes (episode_id, verdict, checked_at) VALUES (?, ?, ?)").run(id, verdict, startedAt);
  };
  // Week one: mostly wrong. Week two: mostly right. The curve should say so.
  add("a1", "2026-12-01T10:00:00Z", "closed");
  add("a2", "2026-12-02T10:00:00Z", "closed");
  add("a3", "2026-12-03T10:00:00Z", "merged_edited");
  add("b1", "2026-12-08T10:00:00Z", "merged_clean");
  add("b2", "2026-12-09T10:00:00Z", "merged_clean");
  add("b3", "2026-12-10T10:00:00Z", "merged_edited");
  add("b4", "2026-12-11T10:00:00Z", null); // not graded yet: counts as a task, not in the rate

  // A Monday belongs to the week it starts, not the one before.
  add("c1", "2026-12-14T09:00:00Z", "merged_clean");

  const [first, second, third] = episodes.curve();
  expect(third).toMatchObject({ week: "2026-12-14", clean: 1, tasks: 1 });
  expect(first).toMatchObject({ week: "2026-11-30", clean: 0, edited: 1, rejected: 2, tasks: 3 });
  expect(first?.mergeRate).toBeCloseTo(1 / 3);
  expect(second).toMatchObject({ week: "2026-12-07", clean: 2, edited: 1, rejected: 0, tasks: 4 });
  expect(second?.mergeRate).toBe(1);
  expect(second?.cleanRate).toBeCloseTo(2 / 3);
});
