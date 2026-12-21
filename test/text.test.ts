import { describe, expect, it } from "vitest";
import { GitHubChannel } from "../src/channels/github.js";
import { openDb } from "../src/memory/db.js";
import { Episodes } from "../src/memory/episodes.js";
import { describeTool, firstSentence, onIt, plain, took } from "../src/text.js";

describe("plain", () => {
  it("drops markdown a chat app would show as symbols", () => {
    const md = "## Done\n**Fixed** the `cron` error in *src/cron.ts*.\n\n- one\n- two\n\nSee [the PR](https://x.dev/pr/1).\n```ts\nconst a = 1;\n```";
    expect(plain(md)).toBe("Done\nFixed the cron error in src/cron.ts.\n\n• one\n• two\n\nSee the PR (https://x.dev/pr/1).\nconst a = 1;");
  });
  it("keeps code exactly as it was written", () => {
    const md = "Run **this**:\n\n```sh\n# install first\npnpm install\n- a_b_c **kept** `x`\n```\n\nThen *push*.";
    expect(plain(md)).toBe("Run this:\n\n# install first\npnpm install\n- a_b_c **kept** `x`\n\nThen push.");
    expect(plain("```ts\nconst a = 1;")).toBe("const a = 1;");
  });
  it("leaves ordinary text and snake_case alone", () => {
    expect(plain("Set OX_DAILY_BUDGET to 5 * 2 = 10.")).toBe("Set OX_DAILY_BUDGET to 5 * 2 = 10.");
  });
});

describe("describeTool", () => {
  it("tells a tool call as a short sentence", () => {
    expect(describeTool("Read", { file_path: "/w/dply/src/cron.ts" }, "/w/dply")).toBe("Reading cron.ts");
    expect(describeTool("Edit", { file_path: "/w/dply/src/cron.ts" }, "/w/dply")).toBe("Changing cron.ts");
    expect(describeTool("Bash", { command: "pnpm test -- cron" })).toBe("Running the tests");
    expect(describeTool("Bash", { command: "pnpm -s check" })).toBe("Running the checks");
    expect(describeTool("Bash", { command: "git log --oneline" })).toBeUndefined();
  });
  it("keeps the first sentence, without markdown", () => {
    expect(firstSentence("The **count** is pluralised by hand. I'll use plural().")).toBe("The count is pluralised by hand.");
  });
});

describe("onIt", () => {
  it("says it has started like a person would, with no timer", () => {
    const line = onIt("12345", false);
    expect(line).toMatch(/^(On it|Looking|Got it|Sure)/);
    expect(line).not.toMatch(/[0-9]s|·/);
    expect(onIt("12345", false)).toBe(line);
  });
});

describe("GitHub trigger", () => {
  it("answers /ox, not @ox, and never its own comments", () => {
    expect(GitHubChannel.asked("/ox fix the flaky test")).toBe("fix the flaky test");
    expect(GitHubChannel.asked("Thanks!\n\n/ox: add a test")).toBe("add a test");
    expect(GitHubChannel.asked("@ox fix it")).toBeUndefined();
    expect(GitHubChannel.asked("see /oxide")).toBeUndefined();
    expect(GitHubChannel.asked("Done in 3m\n\n<!-- ox -->\n/ox")).toBeUndefined();
  });
});

describe("conversations", () => {
  it("keeps one chat's tasks together, and finds the chat's latest", () => {
    const episodes = new Episodes(openDb(":memory:"));
    const first = episodes.start("dply", "fix the typo");
    episodes.link("telegram", "1", "m1", first.id);
    const second = episodes.start("dply", "now open a pull request", "task", first.conversationId);
    episodes.link("telegram", "1", "m2", second.id);
    expect(second.conversationId).toBe(first.id);
    expect(episodes.conversation(first.id).map((e) => e.id)).toEqual([first.id, second.id]);
    expect(episodes.latestInChat("telegram", "1")?.id).toBe(second.id);
    episodes.setSession(second.id, "sess-1");
    expect(episodes.get(second.id)?.sessionId).toBe("sess-1");
  });
});

describe("took", () => {
  it("reads like a person would say it", () => {
    expect(took(200)).toBe("1s");
    expect(took(45_000)).toBe("45s");
    expect(took(180_000)).toBe("3m");
    expect(took(200_000)).toBe("3m 20s");
    expect(took(3_840_000)).toBe("1h 4m");
  });
});
