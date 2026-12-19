#!/usr/bin/env node
/**
 * The daemon: Telegram messages in, pull requests out.
 *
 * Ingress does one thing — validate, parse, enqueue — and never waits for a
 * task. The pool runs them; the dashboard watches; the sweeper grades them
 * afterwards. Everything here is bookkeeping.
 */
import Anthropic from "@anthropic-ai/sdk";
import { ConfigError, loadConfig, type Config } from "./config.js";
import { GitHub } from "./github.js";
import { graduate } from "./graduate.js";
import { openDb } from "./memory/db.js";
import { Episodes } from "./memory/episodes.js";
import { sweep } from "./memory/learn.js";
import { MemoryStore } from "./memory/store.js";
import { parseMessage, titleOf } from "./parse.js";
import { Queue } from "./queue.js";
import { runTask, type Services } from "./run.js";
import { serve } from "./server.js";
import { Telegram, type Incoming } from "./telegram.js";

const HELP = `Send me a task and I'll open a pull request.

  the cron error says "1 parts" instead of "1 part"
  dply: bump the pnpm version in CI

  /repos     repositories I can work in
  /status    what I'm doing, and what it has cost
  /memory    what I've learned
  /graduate  propose proved notes for the repo's CLAUDE.md
  /help      this`;

async function main(): Promise<void> {
  const config = loadConfig();
  const client = new Anthropic();
  const github = new GitHub(config.githubToken);
  const db = openDb(config.dbPath);
  const services: Services = { client, github, episodes: new Episodes(db), memories: new MemoryStore(db), config };
  const orphans = services.episodes.reapOrphans();
  if (orphans > 0) console.log(`  marked ${orphans} interrupted task(s) as failed`);
  if (!config.telegram) {
    throw new ConfigError(
      "The daemon needs a Telegram bot, and TELEGRAM_BOT_TOKEN isn't set.",
      "Set TELEGRAM_BOT_TOKEN and TELEGRAM_OWNER_ID, or use `ox task` and `ox dashboard` without one.",
    );
  }
  const owner = config.telegram.ownerId;
  const telegram = new Telegram(config.telegram.token);
  const queue = new Queue(config.concurrency, (key, error) => {
    console.error(`task ${key} failed: ${error instanceof Error ? error.message : String(error)}`);
  });

  const name = await telegram.whoAmI();
  console.log(`ox is listening as @${name}`);
  console.log(`  repositories: ${Object.keys(config.repos).join(", ")}`);
  console.log(`  concurrency:  ${config.concurrency}`);
  console.log(`  database:     ${config.dbPath}`);

  const stopServer = serve(services, config.port);
  console.log(`  dashboard:    http://localhost:${config.port}`);

  const stopping = new AbortController();
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => {
      console.log(`\nStopping. ${queue.busy} task(s) running — letting them finish.`);
      stopping.abort();
    });
  }

  // Grade finished work on a timer: a pull request merged an hour from now is
  // what teaches the memory layer whether it was right.
  const sweeper = setInterval(() => {
    void sweep(github, services.episodes, services.memories, config.repos)
      .then((swept) => {
        if (swept.settled.length > 0 || swept.retired.length > 0) {
          console.log(`swept: ${swept.settled.length} settled, ${swept.retired.length} retired`);
        }
      })
      .catch((error: unknown) => console.error(`sweep failed: ${error instanceof Error ? error.message : String(error)}`));
  }, config.sweepMinutes * 60_000);
  sweeper.unref();

  const deps: Deps = { services, telegram, queue, config };
  while (!stopping.signal.aborted) {
    let messages: Incoming[];
    try {
      messages = await telegram.receive(30, stopping.signal);
    } catch (error) {
      if (stopping.signal.aborted) break;
      console.error(`Telegram: ${error instanceof Error ? error.message : String(error)}`);
      await pause(5000);
      continue;
    }
    for (const message of messages) {
      // One owner. Anyone else is ignored without a reply, so the bot gives
      // nothing away to a stranger who finds it.
      if (message.fromId !== owner) {
        console.warn(`ignored a message from ${message.fromId}`);
        continue;
      }
      try {
        await handle(deps, message);
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        console.error(`handling failed: ${detail}`);
        await telegram.send(message.chatId, `That didn't work: ${detail}`, message.messageId);
      }
    }
  }

  // A task mid-push shouldn't die because you pressed Ctrl-C.
  await queue.settle();
  stopServer();
  db.close();
  console.log("Stopped.");
}

interface Deps {
  services: Services;
  telegram: Telegram;
  queue: Queue;
  config: Config;
}

async function handle(deps: Deps, message: Incoming): Promise<void> {
  const { services, telegram, queue, config } = deps;
  const parsed = parseMessage(message.text, Object.keys(config.repos));

  if (parsed.kind === "command") {
    await command(deps, message, parsed.command ?? "", parsed.text);
    return;
  }
  if (parsed.text.length === 0) {
    await telegram.send(message.chatId, HELP, message.messageId);
    return;
  }

  const repo = parsed.repo ?? config.defaultRepo;
  if (!repo) {
    await telegram.send(
      message.chatId,
      `Which repository? Put its name first.\n\n${Object.keys(config.repos).join(", ")}`,
      message.messageId,
    );
    return;
  }

  const key = `${message.chatId}:${message.messageId}`;
  const accepted = queue.add({
    key,
    run: async () => {
      await telegram.busy(message.chatId);
      let anchor = message.messageId;
      const outcome = await runTask(
        services,
        repo,
        parsed.text,
        {
          say: async (text) => {
            anchor = await telegram.send(message.chatId, text, anchor === message.messageId ? message.messageId : undefined);
          },
          note: (line) => console.log(`  [${repo}] ${line}`),
        },
      );
      if (outcome.reply) await telegram.send(message.chatId, outcome.reply, anchor);
    },
  });
  if (!accepted) return;
  console.log(`[${repo}] ${titleOf(parsed.text)}`);
  if (queue.busy > config.concurrency) {
    await telegram.send(message.chatId, `Queued — ${config.concurrency} already running.`, message.messageId);
  }
}

async function command(deps: Deps, message: Incoming, name: string, rest: string): Promise<void> {
  const { services, telegram, queue, config } = deps;
  switch (name) {
    case "start":
    case "help":
      await telegram.send(message.chatId, HELP, message.messageId);
      return;
    case "repos": {
      const lines = Object.entries(config.repos).map(
        ([short, url]) => `${short === config.defaultRepo ? "• " : "  "}${short} — ${url}`,
      );
      await telegram.send(message.chatId, `Repositories\n${lines.join("\n")}`, message.messageId);
      return;
    }
    case "status": {
      const stats = services.episodes.stats();
      await telegram.send(
        message.chatId,
        [
          `${queue.busy} running, ${queue.waiting} waiting`,
          `${stats.total} task(s): ${stats.shipped} shipped, ${stats.merged} merged, ${stats.asked} asked, ${stats.failed} failed`,
          `${(stats.inputTokens / 1000).toFixed(0)}k in / ${(stats.outputTokens / 1000).toFixed(0)}k out tokens`,
          `http://localhost:${config.port}`,
        ].join("\n"),
        message.messageId,
      );
      return;
    }
    case "memory": {
      const notes = services.memories.list();
      if (notes.length === 0) {
        await telegram.send(message.chatId, "Nothing learned yet.", message.messageId);
        return;
      }
      const lines = notes
        .slice(0, 30)
        .map((note) => `[${note.kind}] ${note.repo}/${note.subject}: ${note.body} (+${note.helped}/-${note.hurt})`);
      const ready = Object.keys(config.repos).filter((repo) => services.memories.graduationCandidates(repo).length > 0);
      const hint = ready.length > 0 ? `\n\nReady to graduate into CLAUDE.md: ${ready.join(", ")}. Send /graduate.` : "";
      await telegram.send(message.chatId, `${notes.length} note(s)\n\n${lines.join("\n")}${hint}`, message.messageId);
      return;
    }
    case "graduate": {
      const repo = rest.trim().toLowerCase() || config.defaultRepo;
      if (!repo) {
        await telegram.send(message.chatId, `Which repository? /graduate ${Object.keys(config.repos)[0]}`, message.messageId);
        return;
      }
      const result = await graduate(services, repo);
      await telegram.send(
        message.chatId,
        result.pr
          ? `Proposed ${result.notes.length} note(s) for ${repo}'s CLAUDE.md:\n${result.pr.url}\n\nMerge it and I'll drop my own copies. Close it and I'll keep them, and won't ask again.`
          : (result.reason ?? "Nothing to graduate."),
        message.messageId,
      );
      return;
    }
    default:
      await telegram.send(message.chatId, `I don't know /${name}.\n\n${HELP}`, message.messageId);
  }
}

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

main().catch((error: unknown) => {
  if (error instanceof ConfigError) {
    console.error(`${error.message}\n${error.fix}`);
  } else {
    console.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
  }
  process.exitCode = 1;
});
