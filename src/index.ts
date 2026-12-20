#!/usr/bin/env node
/**
 * The daemon: chat messages in, pull requests out.
 *
 * Ingress does one thing — parse, enqueue — and never waits for a task. The
 * pool runs them; the dashboard watches; the sweeper grades them afterwards.
 * Every chat app is a Channel, and nothing here knows which one it is talking
 * to. Everything here is bookkeeping.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { Channel, Message } from "./channels/channel.js";
import { DiscordChannel } from "./channels/discord.js";
import { GitHubChannel } from "./channels/github.js";
import { SlackChannel } from "./channels/slack.js";
import { TelegramChannel } from "./channels/telegram.js";
import { WhatsAppChannel } from "./channels/whatsapp.js";
import { ConfigError, loadConfig, type Config } from "./config.js";
import { usd } from "./cost.js";
import { GitHub } from "./github.js";
import { GitHubApp } from "./github-app.js";
import { githubAuth, ownerLogin, syncRepos } from "./connect.js";
import { spawn } from "node:child_process";
import { graduate } from "./graduate.js";
import { openDb } from "./memory/db.js";
import { Episodes } from "./memory/episodes.js";
import { sweep } from "./memory/learn.js";
import { MemoryStore } from "./memory/store.js";
import { parseMessage, titleOf } from "./parse.js";
import { Queue } from "./queue.js";
import { continuation, runTask, startOfToday, type Services } from "./run.js";
import { serve } from "./server.js";
import { onIt, plain } from "./text.js";
import type { Episode } from "./memory/episodes.js";

const HELP = `Send me a task and I'll open a pull request.

  the cron error says "1 parts" instead of "1 part"
  dply: bump the pnpm version in CI

Keep talking and I keep the context: messages in the same chat are one conversation.
Send /new to start a fresh one.
Commands start with / or, in Slack, with !

  /new       start a new conversation
  /repos     repositories I can work in
  /status    what I'm doing, and what it has cost
  /memory    what I've learned
  /graduate  propose proved notes for the repo's CLAUDE.md
  /help      this`;

/** Every chat app with credentials set. */
export function channelsFor(config: Config, github?: { auth: () => Promise<string>; owner: () => Promise<string | undefined> }): Channel[] {
  const channels: Channel[] = [];
  if (config.telegram) channels.push(new TelegramChannel(config.telegram.token, config.telegram.ownerId));
  if (config.discord) channels.push(new DiscordChannel(config.discord.token, config.discord.ownerId));
  if (config.slack) channels.push(new SlackChannel(config.slack.botToken, config.slack.appToken, config.slack.ownerId));
  if (config.whatsapp) channels.push(new WhatsAppChannel(config.whatsapp));
  if (config.githubComments && github) channels.push(new GitHubChannel(github.auth, config.repos, github.owner));
  return channels;
}

async function main(): Promise<void> {
  const config = loadConfig();
  const app = new GitHubApp();
  const auth = githubAuth(app, config);
  const channels = channelsFor(config, { auth, owner: () => ownerLogin(app, auth) });
  if (channels.length === 0) {
    throw new ConfigError(
      "The daemon needs a chat app to listen on, and none is set up.",
      "Set up Telegram, Discord, Slack or WhatsApp (see .env.example) — or use `ox task` and `ox dashboard` without a chat app.",
    );
  }

  const db = openDb(config.dbPath);
  const github = new GitHub(auth);
  const services: Services = { client: new Anthropic(), github, episodes: new Episodes(db), memories: new MemoryStore(db), config, githubApp: app };
  // The repositories the GitHub App was installed on, now and whenever they change.
  const sync = () =>
    syncRepos(app, config).catch((error: unknown) => {
      console.error(`github: couldn't list the app's repositories: ${error instanceof Error ? error.message : String(error)}`);
      return [];
    });
  await sync();
  setInterval(() => void sync(), 5 * 60_000).unref();
  services.onGitHubConnected = async () => {
    const names = await sync();
    console.log(`github: connected as ${app.app?.slug}[bot], in ${names.join(", ") || "no repositories yet"}`);
  };
  const orphans = services.episodes.reapOrphans();
  if (orphans > 0) console.log(`  marked ${orphans} interrupted task(s) as failed`);

  const queue = new Queue(config.concurrency, (key, error) => {
    console.error(`task ${key} failed: ${error instanceof Error ? error.message : String(error)}`);
  });

  for (const channel of channels) console.log(`ox is listening on ${channel.name} as ${await channel.connect()}`);
  console.log(`  github:       ${app.ready ? `${app.app?.slug}[bot]` : config.githubToken ? "a personal token" : "not connected"}`);
  const names = Object.keys(config.repos);
  console.log(`  repositories: ${names.length === 0 ? "none yet" : names.length <= 4 ? names.join(", ") : `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`}`);
  console.log(`  concurrency:  ${config.concurrency}`);
  console.log(`  engine:       ${config.engine === "claude-code" ? "Claude Code (your Claude plan)" : "Messages API (ANTHROPIC_API_KEY)"}`);
  if (config.engine === "api") console.log(`  daily budget: ${usd(config.dailyBudget)}`);
  console.log(`  database:     ${config.dbPath}`);
  const stopServer = serve(services, config.port);
  console.log(`  dashboard:    http://localhost:${config.port}`);
  if (!app.ready && !config.githubToken) {
    const link = `http://localhost:${config.port}/connect/github`;
    console.log(`\nGitHub isn't connected yet. Opening ${link}`);
    // One click instead of a copied token: open the page for them, on a Mac.
    if (process.platform === "darwin") spawn("open", [link], { stdio: "ignore", detached: true }).unref();
  }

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

  const deps: Deps = { services, queue, config };
  const listening = Promise.all(
    channels.map((channel) =>
      channel.listen(async (message) => {
        try {
          await handle(deps, channel, message);
        } catch (error) {
          const detail = error instanceof Error ? error.message : String(error);
          console.error(`${channel.name}: handling failed: ${detail}`);
          await channel.send(message.chat, `That didn't work: ${detail}`, message.id).catch(() => {});
        }
      }, stopping.signal),
    ),
  );
  // Once asked to stop, give the chat apps' long polls five seconds, not thirty.
  await Promise.race([
    listening,
    new Promise<void>((done) => stopping.signal.addEventListener("abort", () => setTimeout(done, 5000).unref(), { once: true })),
  ]);

  // A task mid-push shouldn't die because you pressed Ctrl-C.
  await queue.settle();
  stopServer();
  db.close();
  console.log("Stopped.");
  // Everything that matters has finished; a poll still hanging up shouldn't keep the process alive.
  process.exit(0);
}

interface Deps {
  services: Services;
  queue: Queue;
  config: Config;
}

/** How long a chat's last task stays the context for the next message. */
const CONVERSATION_MS = 60 * 60_000;
/** Chats whose next message starts a new conversation (after /new). */
const fresh = new Set<string>();
/** Tasks from one chat run one after another, so each sees what the last one did. */
const chains = new Map<string, Promise<unknown>>();

async function handle(deps: Deps, channel: Channel, message: Message): Promise<void> {
  const { services, queue, config } = deps;
  const chatKey = `${channel.name}:${message.chat}`;
  const out = (text: string) => (channel.markdown ? text : plain(text));
  const reply = (text: string) => channel.send(message.chat, out(text), message.id);
  const parsed = parseMessage(message.text, Object.keys(config.repos));

  if (parsed.kind === "command") {
    if (parsed.command === "new") {
      fresh.add(chatKey);
      await reply("Starting fresh. Your next message begins a new conversation.");
      return;
    }
    await command(deps, reply, parsed.command ?? "", parsed.text);
    return;
  }
  if (parsed.text.length === 0) {
    await reply(HELP);
    return;
  }

  // The conversation this message belongs to: the task it replies to, or else
  // the chat's last task if it was recent (or is still running), unless /new.
  const replied = message.replyTo ? services.episodes.byMessage(channel.name, message.chat, message.replyTo) : undefined;
  const latest = replied || fresh.has(chatKey) ? undefined : services.episodes.latestInChat(channel.name, message.chat);
  const recent = latest && (latest.status === "running" || Date.now() - Date.parse(latest.endedAt ?? latest.startedAt) < CONVERSATION_MS);
  const continues = replied ?? (recent ? latest : undefined);
  const pending = chains.has(chatKey);
  fresh.delete(chatKey);

  if (Object.keys(config.repos).length === 0) {
    await reply(`Connect GitHub first, it takes a minute: open http://localhost:${config.port}/connect/github on the laptop running ox, and choose the repositories I can work in.`);
    return;
  }
  const repo = parsed.repo ?? continues?.repo ?? config.defaultRepo;
  if (!repo) {
    await reply(`Which repository? Put its name first.\n\n${Object.keys(config.repos).join(", ")}`);
    return;
  }

  const previous = chains.get(chatKey) ?? Promise.resolve();
  let settle!: () => void;
  const done = new Promise<void>((resolve) => (settle = resolve));
  const accepted = queue.add({
    key: `${chatKey}:${message.id}`,
    run: async () => {
      try {
        await previous;
        // Decided now, not when the message arrived: the task before may have just finished.
        let earlier: Episode | undefined;
        if (continues) earlier = services.episodes.conversation(continues.conversationId).at(-1) ?? continues;
        else if (pending) earlier = services.episodes.latestInChat(channel.name, message.chat);
        const resumable = earlier?.sessionId && config.engine === "claude-code";
        const task = earlier && !resumable ? continuation(earlier, parsed.text) : parsed.text;

        await channel.busy(message.chat);
        let episodeId: string | undefined;
        const sentIds: string[] = [];
        const link = (id: string) => {
          if (episodeId) services.episodes.link(channel.name, message.chat, id, episodeId);
          else sentIds.push(id);
        };
        // One short, human "on it". The step-by-step stays on the dashboard; the chat gets the answer.
        // On GitHub the 👀 on the comment already says it, so nothing is posted until the answer.
        if (channel.name !== "github") link(await channel.send(message.chat, onIt(message.id, earlier !== undefined), message.id));
        const outcome = await runTask(
          services,
          repo,
          task,
          {
            started: (id) => {
              episodeId = id;
              link(message.id);
              for (const sent of sentIds.splice(0)) link(sent);
            },
            say: async () => {
              // The API engine's running commentary goes to the status, not as messages.
            },
            note: (line) => console.log(`  [${repo}] ${line}`),
          },
          {
            ...(earlier ? { followUp: earlier, conversation: earlier } : {}),
            ...(message.pullRequest ? { pullRequest: message.pullRequest } : {}),
          },
        );
        const finished = outcome.episodeId ? services.episodes.get(outcome.episodeId) : undefined;
        link(await channel.send(message.chat, out(finalWords(finished, outcome.reply, config.port)), message.id));
      } finally {
        settle();
      }
    },
  });
  if (!accepted) return;
  chains.set(chatKey, done);
  void done.then(() => {
    if (chains.get(chatKey) === done) chains.delete(chatKey);
  });
  console.log(`[${channel.name} → ${repo}]${continues || pending ? " (same conversation)" : ""} ${titleOf(parsed.text)}`);
  if (pending) await reply("Got it. I'll do this right after the one I'm on.");
}

/** The last message of a task, the way a colleague would say it. */
function finalWords(episode: Episode | undefined, fallback: string, port = 4319): string {
  if (!episode) return fallback;
  const summary = episode.summary?.trim();
  switch (episode.status) {
    case "shipped":
      return `${summary ? `${summary}\n\n` : "Opened a pull request.\n\n"}${episode.prUrl ?? ""}`.trim();
    case "failed":
      // GitHub said no: say what to do about it, not the raw API error.
      if (/by integration/i.test(episode.error ?? "")) {
        return `I made the change but the ox app isn't allowed to push it to ${episode.repo}. If it touches GitHub Actions workflows, give the app the Workflows permission (its settings on GitHub, Permissions, Workflows: Read and write), accept it, then ask me again.`;
      }
      if (/\b(401|403)\b|not accessible|Bad credentials/i.test(episode.error ?? "")) {
        return `I did the work but GitHub won't let me push to ${episode.repo}. Open http://localhost:${port}/connect/github on your laptop, sign in with GitHub and choose the repositories I can use, then ask me again.`;
      }
      return `Sorry, I couldn't finish that. ${episode.error ?? "Something went wrong"}.`;
    default:
      return summary || fallback || "Done.";
  }
}

async function command(deps: Deps, reply: (text: string) => Promise<string>, name: string, rest: string): Promise<void> {
  const { services, queue, config } = deps;
  switch (name) {
    case "start":
    case "help":
      await reply(HELP);
      return;
    case "repos": {
      const lines = Object.entries(config.repos).map(([short, url]) => `${short === config.defaultRepo ? "• " : "  "}${short} — ${url}`);
      await reply(`Repositories\n${lines.join("\n")}`);
      return;
    }
    case "status": {
      const stats = services.episodes.stats();
      await reply(
        [
          `${queue.busy} running, ${queue.waiting} waiting`,
          `${stats.total} task(s): ${stats.shipped} shipped, ${stats.merged} merged, ${stats.asked} asked, ${stats.failed} failed`,
          `${usd(services.episodes.spentSince(startOfToday()))} spent today of ${usd(config.dailyBudget)}, ${usd(stats.costUsd)} in all`,
          `http://localhost:${config.port}`,
        ].join("\n"),
      );
      return;
    }
    case "memory": {
      const notes = services.memories.list();
      if (notes.length === 0) {
        await reply("Nothing learned yet.");
        return;
      }
      const lines = notes.slice(0, 30).map((note) => `[${note.kind}] ${note.repo}/${note.subject}: ${note.body} (+${note.helped}/-${note.hurt})`);
      const ready = Object.keys(config.repos).filter((repo) => services.memories.graduationCandidates(repo).length > 0);
      const hint = ready.length > 0 ? `\n\nReady to graduate into CLAUDE.md: ${ready.join(", ")}. Send /graduate.` : "";
      await reply(`${notes.length} note(s)\n\n${lines.join("\n")}${hint}`);
      return;
    }
    case "graduate": {
      const repo = rest.trim().toLowerCase() || config.defaultRepo;
      if (!repo) {
        await reply(`Which repository? /graduate ${Object.keys(config.repos)[0]}`);
        return;
      }
      const result = await graduate(services, repo);
      await reply(
        result.pr
          ? `Proposed ${result.notes.length} note(s) for ${repo}'s CLAUDE.md:\n${result.pr.url}\n\nMerge it and I'll drop my own copies. Close it and I'll keep them, and won't ask again.`
          : (result.reason ?? "Nothing to graduate."),
      );
      return;
    }
    default:
      await reply(`I don't know /${name}.\n\n${HELP}`);
  }
}

main().catch((error: unknown) => {
  if (error instanceof ConfigError) {
    console.error(`${error.message}\n${error.fix}`);
  } else {
    console.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
  }
  process.exitCode = 1;
});
