import { describe, expect, it } from "vitest";
import { changedPaths, verdictOf } from "../src/claude-code.js";
import { loadConfig } from "../src/config.js";

describe("verdictOf", () => {
  it("reads the last <ox> block", () => {
    const text = 'Done. <ox>{"action":"ask","question":"old"}</ox> then <ox>{"action":"pr","title":"Fix it","branch":"fix-it","notes":[]}</ox>';
    expect(verdictOf(text)).toMatchObject({ action: "pr", title: "Fix it", branch: "fix-it" });
  });
  it("refuses a block that isn't JSON or names no action", () => {
    expect(verdictOf("<ox>not json</ox>")).toBeUndefined();
    expect(verdictOf('<ox>{"action":"merge"}</ox>')).toBeUndefined();
    expect(verdictOf("no block at all")).toBeUndefined();
  });
});

describe("changedPaths", () => {
  it("lists edits and new files, marks deletions, skips renames", () => {
    const porcelain = [" M src/a.ts", "?? src/new.ts", " D old.ts", "R  b.ts", "a.ts", ""].join("\0");
    expect(changedPaths(porcelain)).toEqual([
      { path: "src/a.ts", deleted: false },
      { path: "src/new.ts", deleted: false },
      { path: "old.ts", deleted: true },
    ]);
  });
});

describe("engine", () => {
  const base = { OX_REPOS: "ishyverma/dply", GITHUB_TOKEN: "x" };
  it("uses Claude Code when there is no API key, and the API when there is", () => {
    expect(loadConfig({ ...base }).engine).toBe("claude-code");
    expect(loadConfig({ ...base, ANTHROPIC_API_KEY: "k" }).engine).toBe("api");
    expect(loadConfig({ ...base, ANTHROPIC_API_KEY: "k", OX_ENGINE: "claude-code" }).engine).toBe("claude-code");
  });
  it("refuses an engine it doesn't know", () => {
    expect(() => loadConfig({ ...base, OX_ENGINE: "gpt" })).toThrow(/isn't an engine/);
  });
});
