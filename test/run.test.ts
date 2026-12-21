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
import { carriesOn, continuation, runTask, startOfToday, type Services } from "../src/run.js";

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

test("a reply about an open pull request works on its branch and pushes to it", async () => {
  const s = services();
  const earlier = s.episodes.start("dply", "fix the plural");
  s.episodes.finish(earlier.id, { status: "shipped", prNumber: 41, prUrl: "https://github.com/ishyverma/dply/pull/41" });
  const pushed: unknown[] = [];
  const github = {
    defaultBranch: vi.fn(async () => "main"),
    openBranch: vi.fn(async () => "ox/fix-plural-ab12"),
    readFile: vi.fn(async () => "old"),
    pushToBranch: vi.fn(async (input: unknown) => void pushed.push(input)),
  };
  // A model that stages one file, then asks to open a pull request.
  const turns = [
    [{ type: "tool_use", id: "t1", name: "propose_change", input: { path: "a.ts", content: "new", why: "tests" } }],
    [{ type: "tool_use", id: "t2", name: "open_pull_request", input: { title: "Add the tests", body: "b", branch_slug: "x" } }],
  ];
  const stream = vi.fn(() => ({
    finalMessage: async () => ({ content: turns.shift(), stop_reason: "tool_use", usage: { input_tokens: 1, output_tokens: 1 } }),
  }));
  const run = { ...s, github: github as unknown as GitHub, client: { messages: { stream } } as unknown as Anthropic };

  const outcome = await runTask(run, "dply", "also the tests", quiet, { followUp: s.episodes.get(earlier.id)! });
  expect(github.defaultBranch).not.toHaveBeenCalled();
  expect(pushed).toEqual([{ repo: "ishyverma/dply", branch: "ox/fix-plural-ab12", message: "Add the tests", changes: [{ path: "a.ts", content: "new" }] }]);
  // Same pull request, not a new one.
  expect(outcome.prUrl).toBe("https://github.com/ishyverma/dply/pull/41");
  expect(s.episodes.get(outcome.episodeId)?.prNumber).toBe(41);

  // Once it is merged or closed, a reply starts from the default branch instead.
  github.openBranch.mockResolvedValueOnce(undefined as unknown as string);
  turns.push([{ type: "text", text: "Nothing to change." }] as never);
  await runTask(run, "dply", "and the docs", quiet, { followUp: s.episodes.get(earlier.id)! });
  expect(github.defaultBranch).toHaveBeenCalledOnce();
});

test("a long chain of replies keeps only its newest context", () => {
  const s = services();
  const long = s.episodes.start("dply", `This continues an earlier task.${"x".repeat(9000)}END`);
  const text = continuation(s.episodes.get(long.id)!, "and one more thing");
  expect(text.length).toBeLessThan(5000);
  expect(text).toContain("END");
});

test("one pull request is one thread, however long it was quiet, and so is one opened from it", () => {
  const s = services();
  const later = Date.now() + 5 * 24 * 60 * 60_000;
  const first = s.episodes.start("dply", "fix it");
  s.episodes.finish(first.id, { status: "shipped", prNumber: 3, prUrl: "https://github.com/ishyverma/dply/pull/3" });
  s.episodes.link("github", "ishyverma/dply#2", "c1", first.id);

  const on = (channel: string, chat: string) => carriesOn(s.episodes, { channel, chat }, later)?.id;
  expect(on("github", "ishyverma/dply#2")).toBe(first.id);
  expect(on("github", "ishyverma/dply#3")).toBe(first.id);
  expect(on("github", "ishyverma/dply#4")).toBeUndefined();
  // A chat app still moves on after an hour.
  s.episodes.link("telegram", "7", "m1", first.id);
  expect(on("telegram", "7")).toBeUndefined();
});

test("a question or a failed push in between forgets neither the session nor the pull request", () => {
  const s = services();
  const first = s.episodes.start("dply", "fix it");
  s.episodes.setSession(first.id, "session-1");
  s.episodes.finish(first.id, { status: "shipped", prNumber: 3, prUrl: "https://github.com/ishyverma/dply/pull/3" });
  const second = s.episodes.start("dply", "and this", "task", first.conversationId);
  s.episodes.finish(second.id, { status: "failed", error: "403" });
  expect(s.episodes.standing(first.conversationId)).toMatchObject({ id: second.id, status: "failed", sessionId: "session-1", prNumber: 3 });
});
