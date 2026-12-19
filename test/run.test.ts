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
import { continuation, runTask, startOfToday, type Services } from "../src/run.js";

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

test("a reply finds its task, even by a 19-digit Discord id", () => {
  const s = services();
  const episode = s.episodes.start("dply", "fix the plural");
  const snowflake = "1234567890123456789"; // past what a JS number holds exactly
  s.episodes.link("discord", "998877665544332211", snowflake, episode.id);

  expect(s.episodes.byMessage("discord", "998877665544332211", snowflake)?.id).toBe(episode.id);
  // The neighbouring id a lossy round trip would produce must not match.
  expect(s.episodes.byMessage("discord", "998877665544332211", "1234567890123456800")).toBeUndefined();
  // Same id in another channel or chat is a different message.
  expect(s.episodes.byMessage("telegram", "998877665544332211", snowflake)).toBeUndefined();
});

test("a continuation carries what came before", () => {
  const s = services();
  const asked = s.episodes.start("dply", "rename the config option");
  s.episodes.finish(asked.id, { status: "answered", summary: "Which option — OX_STATE or OX_DB?" });
  const text = continuation(s.episodes.get(asked.id)!, "OX_STATE");
  expect(text).toContain("Earlier task: rename the config option");
  expect(text).toContain("You said: Which option");
  expect(text).toContain("The owner's reply: OX_STATE");
  expect(text).toContain("this is the answer");

  const shipped = s.episodes.start("dply", "fix the plural");
  s.episodes.finish(shipped.id, { status: "shipped", prNumber: 41, prUrl: "https://github.com/x/dply/pull/41" });
  expect(continuation(s.episodes.get(shipped.id)!, "also the tests")).toContain("You opened https://github.com/x/dply/pull/41");
});

test("a long chain of replies keeps only its newest context", () => {
  const s = services();
  const long = s.episodes.start("dply", `This continues an earlier task.${"x".repeat(9000)}END`);
  const text = continuation(s.episodes.get(long.id)!, "and one more thing");
  expect(text.length).toBeLessThan(5000);
  expect(text).toContain("END");
});
