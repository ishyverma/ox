#!/usr/bin/env node
/**
 * The bridge: Telegram messages in, Managed Agents sessions out, replies back.
 * It owns no agent loop and no sandbox — those are Anthropic's side — so this
 * file is mostly bookkeeping about which chat thread is which task.
 */
import Anthropic from "@anthropic-ai/sdk";
import { ConfigError, loadConfig, type Config } from "./config.js";
import { parseMessage, titleOf } from "./parse.js";
import { ensureSetup, type Setup } from "./setup.js";
import { State, type Task } from "./state.js";
import { Telegram, type Incoming } from "./telegram.js";
import { Queue } from "./queue.js";
import { runTurn, sendMessage, startTask, type Outcome } from "./task.js";

const HELP = `Send me a task and I'll open a pull request.

  fix the flaky test in auth.spec.ts
  dply: bump the pnpm version in CI

Reply to one of my messages to carry on the same task.

  /repos    repositories I can work in
  /status   the task I'm on
  /cancel   forget the current task
  /help     this`;

async function main(): Promise<void> {
  const config = loadConfig();
  const client = new Anthropic();
  const telegram = new Telegram(config.telegramToken);
  const state = new State(config.statePath);
  const queue = new Queue(config.concurrency, (key, error) => {
    console.error(`task ${key} failed: ${error instanceof Error ? error.message : String(error)}`);
  });

  const setup = await ensureSetup(client, config);
  const name = await telegram.whoAmI();
  console.log(`ox is listening as @${name}`);
  console.log(`  repositories: ${Object.keys(config.repos).join(", ")}`);
  console.log(`  budget: $${config.budget.toFixed(2)} a task`);
  console.log(`  concurrency: ${config.concurrency} task${config.concurrency === 1 ? "" : "s"} at once`);
  console.log(`  web access: ${config.web ? "on" : "off"}`);

  const stopping = new AbortController();
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => {
      console.log(`\nStopping. ${queue.busy} task(s) still running — letting them finish.`);
      stopping.abort();
    });
  }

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
      // One owner. Anyone else is ignored without a reply, so the bot gives nothing away.
      if (message.fromId !== config.ownerId) {
        console.warn(`ignored a message from ${message.fromId}`);
        continue;
      }
      try {
        await handle({ client, config, setup, telegram, state, queue }, message);
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        console.error(`task failed: ${detail}`);
        await telegram.send(message.chatId, `That didn't work: ${detail}`, message.messageId);
      }
    }
  }
  // A task mid-push shouldn't be killed because you pressed Ctrl-C.
  await queue.settle();
  console.log("All tasks finished.");
}

interface Deps {
  client: Anthropic;
  config: Config;
  setup: Setup;
  telegram: Telegram;
  state: State;
  queue: Queue;
}

async function handle(deps: Deps, message: Incoming): Promise<void> {
  const { config, telegram, state } = deps;
  const parsed = parseMessage(message.text, Object.keys(config.repos));

  if (parsed.kind === "command") {
    switch (parsed.command) {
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
        const task = state.find(message.chatId);
        const pool = `${deps.queue.busy} running, ${deps.queue.waiting} waiting`;
        await telegram.send(
          message.chatId,
          task
            ? `On ${task.repo}, started ${task.startedAt}.\nSession ${task.sessionId}\n${pool}`
            : `Nothing on the go.\n${pool}`,
          message.messageId,
        );
        return;
      }
      case "cancel": {
        const task = state.find(message.chatId);
        if (!task) {
          await telegram.send(message.chatId, "Nothing to cancel.", message.messageId);
          return;
        }
        state.forget(message.chatId, task);
        // The session itself is left alone: it may be mid-push, and its history is worth keeping.
        await telegram.send(message.chatId, `Forgotten. The next message starts fresh.`, message.messageId);
        return;
      }
      default:
        await telegram.send(message.chatId, `I don't know /${parsed.command}.\n\n${HELP}`, message.messageId);
        return;
    }
  }

  if (parsed.text.length === 0) {
    await telegram.send(message.chatId, HELP, message.messageId);
    return;
  }

  // A reply carries on the task it replies to; anything else starts a new one.
  const existing = message.replyToMessageId === undefined ? undefined : state.find(message.chatId, message.replyToMessageId);
  if (existing) {
    await carryOn(deps, message, existing, parsed.text);
    return;
  }
  await begin(deps, message, parsed.repo, parsed.text);
}

async function begin(deps: Deps, message: Incoming, repo: string | undefined, text: string): Promise<void> {
  const { client, config, setup, telegram, state } = deps;
  const chosen = repo ?? config.defaultRepo;
  if (!chosen) {
    await telegram.send(
      message.chatId,
      `Which repository? Start the message with its name.\n\n${Object.keys(config.repos).join(", ")}`,
      message.messageId,
    );
    return;
  }
  const url = config.repos[chosen]!;

  await telegram.busy(message.chatId);
  const sessionId = await startTask(client, config, setup, { repo: chosen, url }, titleOf(text));
  const task: Task = { sessionId, repo: chosen, anchorMessageId: message.messageId, startedAt: new Date().toISOString() };
  state.remember(message.chatId, task);
  console.log(`[${chosen}] ${sessionId}: ${titleOf(text)}`);

  queueWork(deps, message, task, text);
}

async function carryOn(deps: Deps, message: Incoming, task: Task, text: string): Promise<void> {
  await deps.telegram.busy(message.chatId);
  queueWork(deps, message, task, text);
}

/**
 * Hands the work to the pool. Returns at once, so the next message — a /status
 * or a /cancel — is answered while this task runs.
 */
function queueWork(deps: Deps, message: Incoming, task: Task, text: string): void {
  const accepted = deps.queue.add({ key: task.sessionId, run: () => run(deps, message, task, text) });
  if (!accepted) {
    void deps.telegram.send(message.chatId, "That task is already running. Reply when it reports back.", message.messageId);
    return;
  }
  if (deps.queue.busy >= deps.config.concurrency) {
    void deps.telegram.send(message.chatId, `Queued — ${deps.queue.busy} already running.`, message.messageId);
  }
}

/** Sends the message and reports the turn, reconnecting if the stream drops early. */
async function run(deps: Deps, message: Incoming, task: Task, text: string): Promise<void> {
  const { client, telegram, state } = deps;
  let lastMessageId = message.messageId;

  const progress = {
    async say(reply: { text: string }) {
      lastMessageId = await telegram.send(message.chatId, reply.text, lastMessageId === message.messageId ? message.messageId : undefined);
      state.reanchor(message.chatId, task, lastMessageId);
      task = { ...task, anchorMessageId: lastMessageId };
    },
    async approve(name: string, input: unknown) {
      // Nobody is watching a tool call mid-stream, so the safe answer is no.
      // The agent is told to ask in words instead, which reaches the owner.
      console.warn(`denied ${name}: ${JSON.stringify(input).slice(0, 200)}`);
      await telegram.send(message.chatId, `I stopped short of running \`${name}\`. Tell me to go ahead if you want it.`, lastMessageId);
      return false;
    },
  };

  await sendMessage(client, task.sessionId, text);

  const outcome: Outcome = await runTurn(client, task.sessionId, progress);

  if (outcome === "over-budget") {
    await telegram.send(
      message.chatId,
      `That task hit its $${deps.config.budget.toFixed(2)} cap and stopped. Raise OX_BUDGET if it needs more room.`,
      lastMessageId,
    );
  } else if (outcome === "stopped") {
    await telegram.send(message.chatId, "I lost the connection to that task. /status has its session id.", lastMessageId);
  }
}

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

main().catch((error: unknown) => {
  if (error instanceof ConfigError) {
    console.error(`${error.message}\n${error.fix}`);
  } else {
    console.error(error instanceof Error ? error.stack ?? error.message : String(error));
  }
  process.exitCode = 1;
});
