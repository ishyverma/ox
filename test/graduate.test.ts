import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import type { Config } from "../src/config.js";
import { GitHubError, type GitHub } from "../src/github.js";
import { END, graduate, keptNotes, mergeIntoClaudeMd, renderSection, START } from "../src/graduate.js";
import { openDb } from "../src/memory/db.js";
import { Episodes } from "../src/memory/episodes.js";
import { sweep } from "../src/memory/learn.js";
import { MemoryStore, type Memory } from "../src/memory/store.js";
import type { Services } from "../src/run.js";

const repos = { dply: "https://github.com/ishyverma/dply" };

function setup(github: Partial<GitHub>) {
  const db = openDb(join(mkdtempSync(join(tmpdir(), "ox-grad-")), "ox.db"));
  const memories = new MemoryStore(db);
  const episodes = new Episodes(db);
  const services: Services = {
    client: {} as Anthropic,
    github: github as GitHub,
    episodes,
    memories,
    config: { repos, dailyBudget: 5 } as unknown as Config,
  };
  /** A note with a record, as if earlier tasks had graded it. */
  const proved = (subject: string, helped: number, hurt = 0, kind: Memory["kind"] = "rule") => {
    const note = memories.save({ repo: "dply", kind, subject, body: `${subject} body` });
    db.prepare("UPDATE memories SET helped = ?, hurt = ? WHERE id = ?").run(helped, hurt, note.id);
    return note;
  };
  return { db, memories, episodes, services, proved };
}

test("only notes with three clean merges and no rejections graduate", () => {
  const { memories, proved } = setup({});
  proved("ready", 3);
  proved("not yet", 2);
  proved("once wrong", 5, 1);
  proved("procedure", 9, 0, "playbook");
  expect(memories.graduationCandidates("dply").map((m) => m.subject)).toEqual(["ready"]);
});

test("writes a section between markers, grouped by kind", () => {
  const section = renderSection([
    { kind: "command", subject: "tests", body: "Run pnpm test." },
    { kind: "rule", subject: "schema", body: "Never edit it by hand." },
  ] as Memory[]);
  expect(section.startsWith(START)).toBe(true);
  expect(section.endsWith(END)).toBe(true);
  // Rules before commands, whatever order they came in.
  expect(section.indexOf("### Rules")).toBeLessThan(section.indexOf("### Commands"));
  expect(section).toContain("- **schema.** Never edit it by hand.");
});

test("replaces only its own section and leaves the owner's words alone", () => {
  const owner = `# Project\n\nWrite tests first.\n\n${START}\nold\n${END}\n\n## Owner's footer\n`;
  const merged = mergeIntoClaudeMd(owner, `${START}\nnew\n${END}`);
  expect(merged).toContain("Write tests first.");
  expect(merged).toContain("## Owner's footer");
  expect(merged).toContain("new");
  expect(merged).not.toContain("old");
  // No section yet: appended, not prepended over the owner's text.
  expect(mergeIntoClaudeMd("# Mine\n", "S")).toBe("# Mine\n\nS\n");
  expect(mergeIntoClaudeMd(undefined, "S")).toBe("# CLAUDE.md\n\nS\n");
});

test("notes that graduated before survive the next graduation", () => {
  const before = `${START}\n## Learned\n\n### Rules\n\n- **old rule.** Keep it.\n${END}`;
  expect(keptNotes(before)).toEqual(["- **old rule.** Keep it."]);
  expect(keptNotes("no markers here")).toEqual([]);
});

test("proposes CLAUDE.md as a pull request, creating the file if there is none", async () => {
  const opened: { changes: { path: string; content: string }[]; footer?: string }[] = [];
  const github = {
    defaultBranch: vi.fn(async () => "main"),
    readFile: vi.fn(async () => {
      throw new GitHubError("not found", 404);
    }),
    openPullRequest: vi.fn(async (input: (typeof opened)[number]) => {
      opened.push(input);
      return { number: 77, url: "https://github.com/ishyverma/dply/pull/77" };
    }),
  };
  const { services, memories, proved, episodes } = setup(github as unknown as GitHub);
  const note = proved("generated files", 4);

  const result = await graduate(services, "dply");
  expect(result.pr?.number).toBe(77);
  expect(opened[0]?.changes[0]?.path).toBe("CLAUDE.md");
  expect(opened[0]?.changes[0]?.content).toContain("**generated files.**");
  // Documentation only, so the pull request doesn't claim untested code.
  expect(opened[0]?.footer).toContain("Documentation only");
  expect(memories.get(note.id)?.graduatedPr).toBe(77);
  // Not proposed twice while the first is open.
  expect(memories.graduationCandidates("dply")).toEqual([]);
  // A graduation is not task work: it doesn't count towards the success rate.
  expect(episodes.stats().total).toBe(0);
});

test("a merged graduation retires ox's copy; a closed one keeps it for good", async () => {
  const github = {
    defaultBranch: vi.fn(async () => "main"),
    readFile: vi.fn(async () => "# Mine\n"),
    openPullRequest: vi.fn(async () => ({ number: 80, url: "u" })),
    pullState: vi.fn(async () => ({ state: "merged" as const, commits: 1 })),
  };
  const merged = setup(github as unknown as GitHub);
  const note = merged.proved("rule a", 3);
  await graduate(merged.services, "dply");
  await sweep(github as unknown as GitHub, merged.episodes, merged.memories, repos);
  expect(merged.memories.get(note.id)?.retiredCause).toBe("now in CLAUDE.md (#80)");
  // Graduation neither credits nor blames the note.
  expect(merged.memories.get(note.id)?.helped).toBe(3);

  const closedGithub = { ...github, pullState: vi.fn(async () => ({ state: "closed" as const, commits: 1 })) };
  const closed = setup(closedGithub as unknown as GitHub);
  const kept = closed.proved("rule b", 3);
  await graduate(closed.services, "dply");
  await sweep(closedGithub as unknown as GitHub, closed.episodes, closed.memories, repos);
  expect(closed.memories.get(kept.id)?.retiredAt).toBeUndefined();
  expect(closed.memories.get(kept.id)?.graduatedPr).toBe(-80);
  expect(closed.memories.get(kept.id)?.hurt).toBe(0);
  expect(closed.memories.graduationCandidates("dply")).toEqual([]);
});

test("says why when nothing is ready", async () => {
  const { services, proved } = setup({});
  proved("young", 1);
  const result = await graduate(services, "dply");
  expect(result.pr).toBeUndefined();
  expect(result.reason).toContain("three clean merges");
});
