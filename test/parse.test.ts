import { expect, test } from "vitest";
import { parseMessage, slugOf, titleOf } from "../src/parse.js";
import { split } from "../src/channels/channel.js";

const repos = ["dply", "ox"];

test("reads a repository named at the front of a message", () => {
  expect(parseMessage("dply: fix the flaky test", repos)).toEqual({ kind: "task", repo: "dply", text: "fix the flaky test" });
  expect(parseMessage("dply fix the flaky test", repos)).toEqual({ kind: "task", repo: "dply", text: "fix the flaky test" });
  // A word that isn't a configured repository is part of the task, not a repository.
  expect(parseMessage("please fix the flaky test", repos)).toEqual({ kind: "task", text: "please fix the flaky test" });
  // So is a repository name in the middle of a sentence.
  expect(parseMessage("update the dply readme", repos)).toEqual({ kind: "task", text: "update the dply readme" });
});

test("reads commands, with or without the bot's name", () => {
  expect(parseMessage("/status", repos)).toEqual({ kind: "command", command: "status", text: "" });
  expect(parseMessage("/repos@ox_bot", repos)).toEqual({ kind: "command", command: "repos", text: "" });
  expect(parseMessage("/cancel now", repos)).toEqual({ kind: "command", command: "cancel", text: "now" });
});

test("reads ! as a command too, because Slack keeps / for itself", () => {
  expect(parseMessage("!status", repos)).toEqual({ kind: "command", command: "status", text: "" });
  expect(parseMessage("!graduate dply", repos)).toEqual({ kind: "command", command: "graduate", text: "dply" });
});

test("makes a title and a slug from a task", () => {
  expect(titleOf("fix the test\nand tidy up")).toBe("fix the test");
  expect(titleOf("x".repeat(100))).toHaveLength(80);
  expect(slugOf("Fix the flaky test!")).toBe("fix-the-flaky-test");
  expect(slugOf("!!!")).toBe("task");
});

test("splits long replies on line breaks so code survives the cut", () => {
  expect(split("short", 4096)).toEqual(["short"]);
  const long = `${"a".repeat(3000)}\n${"b".repeat(3000)}`;
  const pieces = split(long, 4096);
  expect(pieces.length).toBe(2);
  expect(pieces.every((piece) => piece.length <= 4096)).toBe(true);
  expect(pieces.join("")).toBe(long);
});
