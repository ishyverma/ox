import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { catchUp, changedPaths, verdictOf } from "../src/claude-code.js";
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

describe("catchUp", () => {
  it("brings a clean working copy up to date, and never touches unshipped edits", async () => {
    const root = mkdtempSync(join(tmpdir(), "ox-copy-"));
    const git = (dir: string, ...args: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: dir, stdio: "pipe" });
    const origin = join(root, "origin");
    const copy = join(root, "copy");
    git(root, "init", "-q", "-b", "main", origin);
    const commit = (text: string) => {
      writeFileSync(join(origin, "a.txt"), text);
      git(origin, "add", "-A");
      git(origin, "commit", "-q", "-m", text);
    };
    commit("one");
    git(root, "clone", "-q", origin, copy);
    expect(await catchUp(copy, "main", "")).toBe(false);
    commit("two");
    expect(await catchUp(copy, "main", "")).toBe(true);
    expect(readFileSync(join(copy, "a.txt"), "utf8")).toBe("two");
    writeFileSync(join(copy, "a.txt"), "mine");
    commit("three");
    expect(await catchUp(copy, "main", "")).toBe(false);
    expect(readFileSync(join(copy, "a.txt"), "utf8")).toBe("mine");
  });
});
