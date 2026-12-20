import { describe, expect, it } from "vitest";
import { GitHubChannel } from "../src/channels/github.js";
import { openDb } from "../src/memory/db.js";
import { Episodes } from "../src/memory/episodes.js";
import { Activity } from "../src/status.js";
import { describeTool, firstSentence, plain } from "../src/text.js";

describe("plain", () => {
  it("drops markdown a chat app would show as symbols", () => {
    const md = "## Done\n**Fixed** the `cron` error in *src/cron.ts*.\n\n- one\n- two\n\nSee [the PR](https://x.dev/pr/1).\n```ts\nconst a = 1;\n```";
    expect(plain(md)).toBe("Done\nFixed the cron error in src/cron.ts.\n\n• one\n• two\n\nSee the PR (https://x.dev/pr/1).\nconst a = 1;");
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

describe("Activity", () => {
  it("groups files under one verb and puts what is done in the past tense", () => {
    const a = new Activity();
    for (const line of ["Reading cron.ts", "Reading cron.test.ts", "Running the tests", "Changing cron.ts"]) a.add(line);
    expect(a.lines()).toEqual(["Read cron.ts and cron.test.ts", "Ran the tests", "→ Changing cron.ts"]);
    expect(a.add("Changing cron.ts")).toBe(false);
    expect(a.summary()).toBe("read 2 files, ran the tests, changed cron.ts");
  });
});

describe("GitHub trigger", () => {
  it("answers /ox, not @ox, and never its own comments", () => {
    expect(GitHubChannel.request("/ox fix the flaky test")).toBe("fix the flaky test");
    expect(GitHubChannel.request("Thanks!\n\n/ox: add a test")).toBe("add a test");
    expect(GitHubChannel.request("@ox fix it")).toBeUndefined();
    expect(GitHubChannel.request("see /oxide")).toBeUndefined();
    expect(GitHubChannel.request("Done in 3m\n\n<!-- ox -->\n/ox")).toBeUndefined();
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
