import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cli } from "../src/cli.js";

let logged: string[];
const saved = { ...process.env };

beforeEach(() => {
  logged = [];
  vi.spyOn(console, "log").mockImplementation((line: unknown) => void logged.push(String(line)));
  process.env.OX_REPOS = "ishyverma/dply";
  process.env.GITHUB_TOKEN = "unused";
  process.env.OX_DB = join(mkdtempSync(join(tmpdir(), "ox-cli-")), "ox.db");
  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.TELEGRAM_OWNER_ID;
});

afterEach(() => {
  vi.restoreAllMocks();
  process.env = { ...saved };
});

test("prints the commands when asked, or given nothing", async () => {
  await cli([]);
  await cli(["--help"]);
  expect(logged.filter((line) => line.includes("ox task <repo>"))).toHaveLength(2);
});

test("works with no Telegram bot configured", async () => {
  await cli(["memory"]);
  expect(logged).toEqual(["Nothing learned yet."]);
  await cli(["recall", "dply", "run the tests"]);
  expect(logged.at(-1)).toContain("start cold");
});

test("refuses what it can't do, saying what would work", async () => {
  await expect(cli(["frobnicate"])).rejects.toThrow('There is no "ox frobnicate"');
  await expect(cli(["task", "secret", "x"])).rejects.toThrow('doesn\'t work in "secret"');
  await expect(cli(["task", "dply"])).rejects.toThrow("No task given");
});

test("says which version it is", async () => {
  await cli(["--version"]);
  expect(logged[0]).toMatch(/^\d+\.\d+\.\d+$/);
});
