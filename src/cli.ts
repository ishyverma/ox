#!/usr/bin/env node
/**
 * ox from the terminal. Everything the bot does, without a bot: give a task,
 * read the memory, see what a task would be told, grade finished work, open
 * the dashboard. The quickest way to see ox work, and to show someone else.
 */
import "./env.js";
import { readFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { ConfigError, loadConfig, type Config } from "./config.js";
import { usd } from "./cost.js";
import { DEMO_DB, DEMO_REPOS, openDemo } from "./demo.js";
import { GitHub } from "./github.js";
import { GitHubApp } from "./github-app.js";
import { githubAuth, syncRepos } from "./connect.js";
import { graduate } from "./graduate.js";
import { openDb } from "./memory/db.js";
import { Episodes } from "./memory/episodes.js";
import { sweep } from "./memory/learn.js";
import { MemoryStore } from "./memory/store.js";
import { runTask, type Services } from "./run.js";
import { serve } from "./server.js";

const HELP = `ox — a coding agent that remembers what it learned

  ox serve                     listen on GitHub and your chat apps, with the
                               dashboard and the sweeper
  ox dashboard                 just the dashboard, on localhost
  ox demo                      the dashboard on six weeks of invented history:
                               no keys, no tokens, nothing to set up
  ox task <repo> <task…>       do one task now, and print what happens
  ox recall <repo> <task…>     what a task would be told before it starts
  ox memory [repo]             what ox has learned, with each note's record
  ox sweep                     ask GitHub what happened to open pull requests
  ox graduate <repo>           propose proved notes for the repo's CLAUDE.md
  ox stats [repo]              tasks, merge rate, spend
  ox version                   which ox this is
Settings come from .env in this folder, or the environment; see .env.example.`;

const app = new GitHubApp();

function services(config: Config): Services {
  const db = openDb(config.dbPath);
  return {
    client: new Anthropic(),
    github: new GitHub(githubAuth(app, config)),
    githubApp: app,
    episodes: new Episodes(db),
    memories: new MemoryStore(db),
    config,
  };
}

/** The repository a command names, or the default, or a clear refusal. */
function pickRepo(config: Config, named: string | undefined): string {
  const repo = named?.toLowerCase() ?? config.defaultRepo;
  if (!repo) throw new ConfigError("Which repository?", `Name one: ${Object.keys(config.repos).join(", ")}.`);
  if (!config.repos[repo]) throw new ConfigError(`ox doesn't work in "${repo}".`, `Use one of: ${Object.keys(config.repos).join(", ")}.`);
  return repo;
}

export async function cli(argv: readonly string[]): Promise<void> {
  const [command, ...args] = argv;
  if (!command || command === "help" || command === "--help" || command === "-h") {
    console.log(HELP);
    return;
  }
  if (command === "version" || command === "--version" || command === "-v") {
    const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
    console.log(version);
    return;
  }
  if (command === "serve") {
    // The daemon runs when its module loads.
    await import("./index.js");
    return;
  }

  if (command === "demo") {
    // Needs no settings at all: that is the point of it.
    const db = openDemo();
    const config = { repos: DEMO_REPOS, dailyBudget: 5 } as unknown as Config;
    const demo = { client: undefined, github: undefined, episodes: new Episodes(db), memories: new MemoryStore(db), config } as unknown as Services;
    const port = Number(process.env.OX_PORT) || 4319;
    serve(demo, port, { demo: true });
    console.log(`Demo dashboard on http://localhost:${port}, from invented data in ${DEMO_DB} — Ctrl-C to stop.`);
    await new Promise(() => {});
    return;
  }

  const config = loadConfig();
  // The connected GitHub App's repositories count as much as OX_REPOS.
  await syncRepos(app, config).catch(() => []);

  switch (command) {
    case "dashboard": {
      const s = services(config);
      serve(s, config.port);
      console.log(`Dashboard on http://localhost:${config.port} — Ctrl-C to stop.`);
      await new Promise(() => {});
      return;
    }

    case "task": {
      const [repoArg, ...words] = args;
      const repo = pickRepo(config, repoArg);
      const task = words.join(" ").trim();
      if (!task) throw new ConfigError("No task given.", `For example: ox task ${repo} "fix the typo in the README"`);
      const s = services(config);
      const outcome = await runTask(s, repo, task, {
        say: async (text) => console.log(`\n${text}`),
        note: (line) => console.log(`  · ${line}`),
      });
      const episode = outcome.episodeId ? s.episodes.get(outcome.episodeId) : undefined;
      console.log(`\n${outcome.reply}`);
      if (episode) console.log(`\n${episode.status} · ${usd(episode.costUsd)} · ${episode.id}`);
      return;
    }

    case "recall": {
      const [repoArg, ...words] = args;
      const repo = pickRepo(config, repoArg);
      const found = services(config).memories.recall(repo, words.join(" "));
      if (found.length === 0) {
        console.log("Nothing recalled. The model would start cold.");
        return;
      }
      for (const note of found) console.log(`${note.score.toFixed(2).padStart(6)}  [${note.kind}] ${note.subject}: ${note.body}`);
      return;
    }

    case "memory": {
      const repo = args[0] ? pickRepo(config, args[0]) : undefined;
      const notes = services(config).memories.list(repo);
      if (notes.length === 0) {
        console.log("Nothing learned yet.");
        return;
      }
      for (const note of notes) {
        const record = note.helped || note.hurt ? `+${note.helped}/-${note.hurt}` : "untested";
        console.log(`[${note.kind}] ${note.repo}/${note.subject} (${record})\n    ${note.body}`);
      }
      return;
    }

    case "sweep": {
      const s = services(config);
      const swept = await sweep(s.github, s.episodes, s.memories, config.repos);
      console.log(`Checked ${swept.checked}, settled ${swept.settled.length}, retired ${swept.retired.length}.`);
      for (const { episodeId, verdict } of swept.settled) console.log(`  ${episodeId}: ${verdict}`);
      return;
    }

    case "graduate": {
      const repo = pickRepo(config, args[0]);
      const result = await graduate(services(config), repo);
      console.log(result.pr ? `Proposed ${result.notes.length} note(s): ${result.pr.url}` : (result.reason ?? "Nothing to graduate."));
      return;
    }

    case "stats": {
      const repo = args[0] ? pickRepo(config, args[0]) : undefined;
      const s = services(config);
      const stats = s.episodes.stats(repo);
      const weeks = s.episodes.curve(repo, 6).filter((week) => week.mergeRate !== null);
      console.log(`${stats.total} task(s): ${stats.shipped} shipped, ${stats.merged} merged, ${stats.asked} asked, ${stats.failed} failed`);
      console.log(`Spent ${usd(stats.costUsd)} in all.`);
      for (const week of weeks) {
        const share = Math.round((week.cleanRate ?? 0) * 100);
        console.log(`  week of ${week.week}  ${"█".repeat(Math.round(share / 10)).padEnd(10, "·")}  ${share}% merged untouched`);
      }
      return;
    }

    default:
      throw new ConfigError(`There is no "ox ${command}".`, "Run `ox help` to see the commands.");
  }
}

// Only when run, not when imported by the tests.
if (process.argv[1]?.endsWith("cli.js") || process.argv[1]?.endsWith("cli.ts")) {
  cli(process.argv.slice(2)).catch((error: unknown) => {
    if (error instanceof ConfigError) console.error(`${error.message}\n${error.fix}`);
    else console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
