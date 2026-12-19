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

const REQUESTS = [
  "the cron error says \"1 parts\" instead of \"1 part\"",
  "bump the pnpm version in CI",
  "add --json to dply releases",
  "use the folder name when package.json has none",
  "check for unzip in doctor",
  "document the real response size limit",
  "make the domain check work for Go apps",
  "rename OX_STATE to OX_DB",
];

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

  for (const [kind, subject, body, helped, hurt] of NOTES) {
    const note = memories.save({ repo: "dply", kind, subject, body });
    db.prepare("UPDATE memories SET helped = ?, hurt = ? WHERE id = ?").run(helped, hurt, note.id);
  }
  const wrong = memories.save({ repo: "dply", kind: "command", subject: "build", body: "Build with `npm run build`." });
  memories.retire(wrong.id, "followed by 3 rejected pull request(s)");

  const firstWeek = monday(today);
  firstWeek.setDate(firstWeek.getDate() - 7 * (WEEKS.length - 1));
  const insert = db.prepare(
    `INSERT INTO episodes (id, repo, request, status, pr_number, pr_url, summary, cost_usd, started_at, ended_at)
     VALUES (?, 'dply', ?, 'shipped', ?, ?, ?, ?, ?, ?)`,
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
      insert.run(id, REQUESTS[n % REQUESTS.length]!, number, `https://github.com/ishyverma/dply/pull/${number}`, "Changed one file.", 0.18 + (n % 5) * 0.04, at.toISOString(), at.toISOString());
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
  });
}

/** A fresh demo database. Only ever removes the demo file, never the real one. */
export function openDemo(path = DEMO_DB): Db {
  for (const suffix of ["", "-wal", "-shm"]) rmSync(`${path}${suffix}`, { force: true });
  const db = openDb(path);
  seed(db);
  return db;
}
