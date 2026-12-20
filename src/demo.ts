/**
 * Six weeks of invented history, so anyone can see what ox's memory looks like
 * without an Anthropic key, a GitHub token or a bot.
 *
 * Invented, and labelled as such everywhere it appears: the dashboard shows a
 * banner, and the data lives in its own file that ox never uses for real work.
 * A showcase that passes off sample data as results is worse than no showcase.
 */
import { rmSync } from "node:fs";
import { openDb, type Db } from "./memory/db.js";
import { Episodes } from "./memory/episodes.js";
import { MemoryStore, type Kind } from "./memory/store.js";

export const DEMO_DB = "ox-demo.db";
export const DEMO_REPOS = { dply: "https://github.com/ishyverma/dply" };

const NOTES: [Kind, string, string, number, number][] = [
  ["command", "tests", "Run the suite with `pnpm test`; `npm test` is wrong in this pnpm workspace.", 6, 0],
  ["rule", "generated files", "Never edit dply.schema.json by hand; `pnpm schema` writes it.", 4, 0],
  ["layout", "cost model", "Pricing is src/estimate.ts; fetching AWS prices is src/aws/prices.ts.", 3, 0],
  ["convention", "error messages", "Every UserError takes a message and a fix, and the fix is a full sentence.", 2, 1],
  ["mistake", "static sites", "Claimed static sites were unsupported from a stale README line. Read the code first.", 1, 0],
  ["convention", "imports", "Relative imports end in .js even from .ts files (node16 resolution).", 0, 0],
];

/** What the owner asked, and what ox said when it was done. */
const REQUESTS: [string, string][] = [
  ["the cron error says \"1 parts\" instead of \"1 part\"", "Pluralised the part count in the schedule error with the existing plural() helper."],
  ["bump the pnpm version in CI", "Raised pnpm to 10 in the workflow and in packageManager, so they agree."],
  ["add --json to dply releases", "Added a --json flag that prints the release list as JSON, newest first."],
  ["use the folder name when package.json has none", "Fell back to the folder name for the app name, with a test for an empty package.json."],
  ["check for unzip in doctor", "doctor now checks for unzip, which rollback needs, and says how to install it."],
  ["document the real response size limit", "Corrected the README: responses are limited to 6 MB, not 10 MB."],
  ["make the domain check work for Go apps", "The domain check now probes / instead of a file only Next.js writes."],
  ["rename OX_STATE to OX_DB", "Renamed the setting everywhere it is read and in .env.example."],
];
/** Where each demo task was asked from, in turn. */
const CHANNELS = ["telegram", "slack", "discord", "whatsapp"];

/** [merged untouched, merged after edits, closed] per week, oldest first: getting better. */
const WEEKS: [number, number, number][] = [
  [0, 1, 3],
  [1, 1, 2],
  [1, 2, 1],
  [2, 2, 1],
  [3, 1, 0],
  [4, 1, 0],
];

/** Monday of the week containing `at`, at 10:00 local time. */
function monday(at: Date): Date {
  const day = new Date(at);
  day.setHours(10, 0, 0, 0);
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  return day;
}

/** Fills a database with the demo history, ending in the current week. */
export function seed(db: Db, today = new Date()): void {
  const memories = new MemoryStore(db);
  const episodes = new Episodes(db);

  const notes: string[] = [];
  for (const [kind, subject, body, helped, hurt] of NOTES) {
    const note = memories.save({ repo: "dply", kind, subject, body });
    db.prepare("UPDATE memories SET helped = ?, hurt = ? WHERE id = ?").run(helped, hurt, note.id);
    notes.push(note.id);
  }
  const wrong = memories.save({ repo: "dply", kind: "command", subject: "build", body: "Build with `npm run build`." });
  memories.retire(wrong.id, "followed by 3 rejected pull request(s)");

  const firstWeek = monday(today);
  firstWeek.setDate(firstWeek.getDate() - 7 * (WEEKS.length - 1));
  const insert = db.prepare(
    `INSERT INTO episodes (id, repo, request, status, pr_number, pr_url, summary, cost_usd, input_tokens, output_tokens, started_at, ended_at, conversation_id)
     VALUES (?, 'dply', ?, 'shipped', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const grade = db.prepare("INSERT INTO outcomes (episode_id, verdict, human_diff, checked_at) VALUES (?, ?, ?, ?)");

  let n = 0;
  WEEKS.forEach(([clean, edited, closed], week) => {
    const verdicts = [...Array(clean).fill("merged_clean"), ...Array(edited).fill("merged_edited"), ...Array(closed).fill("closed")];
    verdicts.forEach((verdict: string, i) => {
      const at = new Date(firstWeek);
      at.setDate(at.getDate() + week * 7 + Math.min(i, 4));
      // Nothing dated after now: the demo should never show the future.
      if (at > today) at.setTime(today.getTime() - (verdicts.length - i) * 3600_000);
      const id = `ep_demo${String(n).padStart(3, "0")}`;
      const number = 100 + n;
      const [request, summary] = REQUESTS[n % REQUESTS.length]!;
      const cost = 0.18 + (n % 5) * 0.04;
      // Tokens in proportion to the cost, and a few minutes of work: invented, but the right shape.
      const ended = new Date(at.getTime() + (3 + (n % 6)) * 60_000);
      insert.run(id, request, number, `https://github.com/ishyverma/dply/pull/${number}`, summary, cost, Math.round(cost * 160_000), Math.round(cost * 9_000), at.toISOString(), ended.toISOString(), id);
      // Which notes it started with: the always-on ones and a rotating few.
      memories.noteRecall(id, [notes[0]!, notes[1]!, notes[2 + (n % 4)]!].map((note) => ({ id: note })));
      episodes.link(CHANNELS[n % CHANNELS.length]!, "demo", `m${n}`, id);
      // The first tasks are where the notes were learned.
      if (n < notes.length) db.prepare("UPDATE memories SET source_id = ? WHERE id = ?").run(id, notes[n]!);
      grade.run(id, verdict, verdict === "merged_edited" ? "--- src/cron.ts\n-  `${n} parts`\n+  `${n} ${n === 1 ? \"part\" : \"parts\"}`" : null, at.toISOString());
      n += 1;
    });
  });

  const live = episodes.start("dply", "the domain check calls working Go apps broken");
  episodes.finish(live.id, {
    status: "shipped",
    prNumber: 140,
    prUrl: "https://github.com/ishyverma/dply/pull/140",
    summary: "Probe / instead of /BUILD_ID, which only Next.js writes.",
    costUsd: 0.31,
    inputTokens: 48_200,
    outputTokens: 3_100,
  });
  memories.noteRecall(live.id, [notes[0]!, notes[3]!, notes[4]!].map((note) => ({ id: note })));
  episodes.link("telegram", "demo", "live", live.id);
  episodes.setTrace(live.id, trace(today, 252_000, [
    ["think", "The report says working Go apps fail the domain check. The check must be looking for something only one framework produces."],
    ["step", "Searching the code"],
    ["step", "Reading domain.ts"],
    ["say", "The domain check fetches /BUILD_ID, which only Next.js writes, so every other app looks broken."],
    ["step", "Running the tests"],
    ["think", "Probing / is enough: any server that answers there is up. Keep the timeout as it is."],
    ["step", "Changing domain.ts"],
    ["step", "Running the tests"],
    ["say", "Probe / instead of /BUILD_ID, which only Next.js writes. The tests pass."],
  ]));

  // The same conversation carries on: "also add a test" pushes to the same pull request.
  const more = episodes.start("dply", "also add a test so this can't come back", "task", live.conversationId);
  episodes.finish(more.id, {
    status: "shipped",
    prNumber: 140,
    prUrl: "https://github.com/ishyverma/dply/pull/140",
    summary: "Added a test that runs the check against a plain Go server. It failed before the fix and passes now; pushed it to the same pull request.",
    inputTokens: 21_400,
    outputTokens: 1_900,
  });
  memories.noteRecall(more.id, [notes[0]!].map((note) => ({ id: note })));
  episodes.link("telegram", "demo", "live-2", more.id);
  episodes.setTrace(more.id, trace(today, 118_000, [
    ["step", "Reading domain.test.ts"],
    ["think", "A test with a stub server that answers / but has no /BUILD_ID reproduces the original report."],
    ["step", "Writing go-server.test.ts"],
    ["step", "Running the tests"],
    ["say", "Added a test that runs the check against a plain Go server."],
  ]));

  // One task still under way, so the dashboard shows what "working" looks like.
  const working = episodes.start("dply", "add a test for the singular case of the cron error");
  memories.noteRecall(working.id, [notes[0]!, notes[1]!].map((note) => ({ id: note })));
  episodes.link("slack", "demo", "working", working.id);
  episodes.setTrace(working.id, trace(today, 0, [
    ["think", "The singular case is the one the bug was about, so the test should name it: one part, not one parts."],
    ["step", "Reading cron.test.ts"],
    ["step", "Running the tests"],
    ["say", "The suite passes before the change, so there is no test for one part yet. Adding one next to the plural case."],
    ["step", "Changing cron.test.ts"],
  ]));
}

/** An invented trace: what a task thought, said and did, spread over `ms`. */
function trace(at: Date, ms: number, items: [string, string][]) {
  return {
    startedAt: at.toISOString(),
    ...(ms ? { endedAt: new Date(at.getTime() + ms).toISOString() } : {}),
    items: items.map(([kind, text], i) => ({ kind, text, at: Math.round(((i + 1) / items.length) * (ms || 60_000)) })),
  };
}

/** A fresh demo database. Only ever removes the demo file, never the real one. */
export function openDemo(path = DEMO_DB): Db {
  for (const suffix of ["", "-wal", "-shm"]) rmSync(`${path}${suffix}`, { force: true });
  const db = openDb(path);
  seed(db);
  return db;
}
