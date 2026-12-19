import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import type { Config } from "../src/config.js";
import type { GitHub } from "../src/github.js";
import { openDb } from "../src/memory/db.js";
import { Episodes } from "../src/memory/episodes.js";
import { MemoryStore } from "../src/memory/store.js";
import { runTask, startOfToday, type Services } from "../src/run.js";

const config = {
  repos: { dply: "https://github.com/ishyverma/dply" },
  dailyBudget: 1,
} as unknown as Config;

function services(): Services & { called: () => number; db: ReturnType<typeof openDb> } {
  const db = openDb(join(mkdtempSync(join(tmpdir(), "ox-run-")), "ox.db"));
  const stream = vi.fn(() => {
    throw new Error("the model should not have been called");
  });
  return {
    client: { messages: { stream } } as unknown as Anthropic,
    github: { defaultBranch: vi.fn(async () => "main") } as unknown as GitHub,
    episodes: new Episodes(db),
    memories: new MemoryStore(db),
    config,
    called: () => stream.mock.calls.length,
    db,
  };
}

const quiet = { say: async () => {}, note: () => {} };

test("refuses new work once the day's budget is spent, before spending more", async () => {
  const s = services();
  const earlier = s.episodes.start("dply", "an expensive morning");
  s.episodes.finish(earlier.id, { status: "shipped", costUsd: 1.2 });

  const outcome = await runTask(s, "dply", "one more thing", quiet);
  expect(outcome.reply).toContain("limit");
  expect(outcome.reply).toContain("$1.20");
  // No episode, no model call: the cap fires before anything is spent.
  expect(s.called()).toBe(0);
  expect(s.episodes.recent()).toHaveLength(1);
});

test("yesterday's spending does not count against today", async () => {
  const s = services();
  const lastNight = new Date(Date.parse(startOfToday()) - 3600_000).toISOString();
  s.db
    .prepare("INSERT INTO episodes (id, repo, request, status, cost_usd, started_at) VALUES ('ep_y','dply','late','shipped',9,?)")
    .run(lastNight);

  expect(s.episodes.spentSince(startOfToday())).toBe(0);
  // $9 last night, a $1 daily cap, and today's task still goes ahead — it
  // fails only because the stub model refuses to be called.
  const outcome = await runTask(s, "dply", "a new day", quiet);
  expect(outcome.reply).not.toContain("limit");
  expect(s.called()).toBe(1);
});

test("a repository it doesn't work in is refused without a task", async () => {
  const s = services();
  const outcome = await runTask(s, "secret-repo", "anything", quiet);
  expect(outcome.reply).toContain("don't work in");
  expect(s.episodes.recent()).toHaveLength(0);
});

test("a failure is recorded, not lost", async () => {
  const s = services();
  const outcome = await runTask(s, "dply", "fix the thing", quiet);
  expect(outcome.reply).toContain("didn't work");
  const [episode] = s.episodes.recent();
  expect(episode?.status).toBe("failed");
  expect(episode?.error).toContain("should not have been called");
});
