import { expect, test } from "vitest";
import { loadConfig, parseRepos, repoName, repoUrl } from "../src/config.js";

const base = {
  TELEGRAM_BOT_TOKEN: "123:abc",
  TELEGRAM_OWNER_ID: "4242",
  GITHUB_TOKEN: "ghp_x",
  OX_REPOS: "ishyverma/dply",
} as NodeJS.ProcessEnv;

test("reads repositories as owner/name or as a GitHub link", () => {
  expect(repoUrl("ishyverma/dply")).toBe("https://github.com/ishyverma/dply");
  expect(repoUrl("https://github.com/ishyverma/dply")).toBe("https://github.com/ishyverma/dply");
  expect(repoUrl("github.com/ishyverma/dply.git")).toBe("https://github.com/ishyverma/dply");
  expect(() => repoUrl("not a repo")).toThrow("isn't a GitHub repository");
  expect(() => repoUrl("https://gitlab.com/a/b")).toThrow("isn't a GitHub repository");
  expect(repoName("https://github.com/ishyverma/dply")).toBe("dply");
});

test("names repositories after the repo, or after the label given", () => {
  expect(parseRepos("ishyverma/dply, ishyverma/ox")).toEqual({
    dply: "https://github.com/ishyverma/dply",
    ox: "https://github.com/ishyverma/ox",
  });
  expect(parseRepos("web = me/my-site")).toEqual({ web: "https://github.com/me/my-site" });
});

test("one repository is its own default", () => {
  expect(loadConfig(base).defaultRepo).toBe("dply");
  // With several and none named, ox asks rather than guessing.
  expect(loadConfig({ ...base, OX_REPOS: "me/a, me/b" }).defaultRepo).toBeUndefined();
});

test("refuses settings it cannot act on", () => {
  expect(() => loadConfig({ ...base, TELEGRAM_OWNER_ID: "me" })).toThrow("isn't a Telegram user ID");
  expect(() => loadConfig({ ...base, OX_DEFAULT_REPO: "nope" })).toThrow("isn't one of the repositories");
});

test("needs no token or repositories up front: Connect GitHub can supply both", () => {
  const config = loadConfig({});
  expect(config.githubToken).toBe("");
  expect(config.repos).toEqual({});
  expect(config.defaultRepo).toBeUndefined();
});

test("numbers fall back to their defaults, and refuse nonsense", () => {
  const config = loadConfig(base);
  expect(config.port).toBe(4319);
  expect(config.sweepMinutes).toBe(15);
  expect(config.dbPath).toBe("ox.db");
  expect(loadConfig({ ...base, OX_PORT: "8080" }).port).toBe(8080);
  expect(() => loadConfig({ ...base, OX_PORT: "80" })).toThrow("isn't a whole number");
  expect(() => loadConfig({ ...base, OX_SWEEP_MINUTES: "nope" })).toThrow("isn't a whole number");
});

test("Telegram is optional, but never half-configured", () => {
  const { TELEGRAM_BOT_TOKEN: _token, TELEGRAM_OWNER_ID: _owner, ...noBot } = base;
  expect(loadConfig(noBot).telegram).toBeUndefined();
  expect(loadConfig(base).telegram).toEqual({ token: "123:abc", ownerId: 4242 });
  // A token with no owner would answer anyone who found the bot.
  expect(() => loadConfig({ ...noBot, TELEGRAM_BOT_TOKEN: "123:abc" })).toThrow("would answer anyone");
  expect(() => loadConfig({ ...noBot, TELEGRAM_OWNER_ID: "4242" })).toThrow("TELEGRAM_BOT_TOKEN isn't");
});

test("a default repository left blank in .env counts as unset", () => {
  expect(loadConfig({ ...base, OX_DEFAULT_REPO: "" }).defaultRepo).toBe("dply");
  expect(loadConfig({ ...base, OX_DEFAULT_REPO: "  ", OX_REPOS: "me/a, me/b" }).defaultRepo).toBeUndefined();
});

test("concurrency reads like the other numbers: blank is the default, nonsense is refused", () => {
  expect(loadConfig({ ...base, OX_CONCURRENCY: "" }).concurrency).toBe(2);
  expect(loadConfig({ ...base, OX_CONCURRENCY: "4" }).concurrency).toBe(4);
  expect(() => loadConfig({ ...base, OX_CONCURRENCY: "0" })).toThrow("isn't a whole number from 1 to 10");
  expect(() => loadConfig({ ...base, OX_CONCURRENCY: "11" })).toThrow("isn't a whole number from 1 to 10");
});
