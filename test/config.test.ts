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
  expect(() => loadConfig({ ...base, OX_BUDGET: "-1" })).toThrow("isn't an amount in dollars");
  expect(() => loadConfig({ ...base, OX_REPOS: "" })).toThrow("OX_REPOS isn't set");
});

test("the web is off unless it is asked for", () => {
  expect(loadConfig(base).web).toBe(false);
  expect(loadConfig({ ...base, OX_WEB: "true" }).web).toBe(true);
});
