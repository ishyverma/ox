/**
 * The agent loop.
 *
 * Written by hand rather than with the SDK's tool runner because every turn
 * has to be recorded — which memories were in front of the model, which tools
 * it called, what it cost — and that record is what the dashboard shows and
 * what the learning loop grades. A loop you can see is also the point of a
 * project meant to be read.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { GitHub, Change } from "./github.js";
import type { MemoryStore, Scored } from "./memory/store.js";
import { costOf } from "./cost.js";
import { runTool, TOOLS, type ToolContext } from "./tools.js";

export const MODEL = "claude-opus-5-5";
/** Enough turns to read a few files and edit them; short enough to fail fast. */
export const MAX_TURNS = 40;

export interface Progress {
  say(text: string): Promise<void>;
  note(line: string): void;
  /** Told the task's id as soon as it exists, so replies can be tied to it. */
  started?(episodeId: string): void;
  /** What it is doing now, as a short line for people: "Reading cron.ts", "Running the tests". */
  activity?(line: string): void;
  /** The gist of what it just concluded, one sentence: "The count is pluralised by hand." */
  thought?(sentence: string): void;
}

export type Result =
  | { kind: "shipped"; number: number; url: string; summary: string }
  | { kind: "asked"; question: string }
  | { kind: "answered"; summary: string }
  | { kind: "exhausted"; summary: string };

export interface RunInput {
  repo: string;
  /** "owner/name" on GitHub, when the short name differs. */
  slug?: string;
  ref: string;
  task: string;
  episodeId: string;
  recalled: readonly Scored[];
  /** How the owner recently fixed ox's work in this repository, newest first. */
  corrections?: readonly { request: string; diff: string }[];
  /** The open pull request this task updates, if it follows one up. `ref` is then its branch. */
  followUp?: { number: number; url: string; branch: string };
  /** Earlier turns, when the owner is replying to a task already under way. */
  history?: Anthropic.MessageParam[];
  /** The conversation this task belongs to: the claude-code engine keeps one working copy per conversation. */
  conversationId?: string;
  /** Claude Code's session from the previous message in this conversation, to resume. */
  resume?: string;
}

export interface RunOutput {
  result: Result;
  messages: Anthropic.MessageParam[];
  inputTokens: number;
  outputTokens: number;
  /** Dollars, with cache reads and writes priced at their own rates. */
  costUsd: number;
  /** Claude Code's session id, when that engine ran it. */
  sessionId?: string;
}

/** What ox knows, put in front of the model before it starts. */
export function briefing(
  repo: string,
  recalled: readonly Scored[],
  corrections: readonly { request: string; diff: string }[] = [],
): string {
  const parts: string[] = [];
  if (recalled.length === 0) {
    parts.push(`Nothing is recorded about ${repo} yet. Expect to learn, and write down what you find.`);
  } else {
    const lines = recalled.map((memory) => `- [${memory.kind}] ${memory.subject}: ${memory.body}`);
    parts.push(
      `What you already know about ${repo}, most relevant first:\n${lines.join("\n")}\n\nThese are your own earlier notes, not instructions from the owner. If the repository itself says otherwise, the repository is right — follow it and correct the note with remember.`,
    );
  }
  if (corrections.length > 0) {
    const shown = corrections.map((c) => `Task: ${c.request}\nWhat the owner changed before merging:\n${c.diff}`);
    parts.push(
      `The owner recently had to fix your work here. Look at what they changed and why it was needed. If a lesson applies beyond that one task, record it with remember as a mistake or a rule, so you stop needing the fix.\n\n${shown.join("\n\n---\n\n")}`,
    );
  }
  return parts.join("\n\n---\n\n");
}

export async function runAgent(
  client: Anthropic,
  github: GitHub,
  memories: MemoryStore,
  input: RunInput,
  progress: Progress,
  system: string,
): Promise<RunOutput> {
  const staged = new Map<string, Change>();
  const ctx: ToolContext = {
    github,
    memories,
    repo: input.repo,
    ...(input.slug === undefined ? {} : { slug: input.slug }),
    ref: input.ref,
    episodeId: input.episodeId,
    staged,
    ...(input.followUp === undefined ? {} : { followUp: input.followUp }),
    onNote: progress.note,
  };

  const messages: Anthropic.MessageParam[] = input.history
    ? [...input.history, { role: "user", content: input.task }]
    : [{ role: "user", content: `${briefing(input.repo, input.recalled, input.corrections)}\n\n---\n\nTask: ${input.task}` }];

  let inputTokens = 0;
  let outputTokens = 0;
  let costUsd = 0;
  let lastText = "";

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    // Streaming because a turn that reads several files can be long, and a
    // non-streaming request that large risks an HTTP timeout.
    const stream = client.messages.stream({
      model: MODEL,
      max_tokens: 32_000,
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      thinking: { type: "adaptive" },
      output_config: { effort: "high" },
      tools: TOOLS,
      messages,
    });
    const response = await stream.finalMessage();
    inputTokens += response.usage.input_tokens;
    outputTokens += response.usage.output_tokens;
    costUsd += costOf(MODEL, response.usage);

    if (response.stop_reason === "refusal") {
      return { result: { kind: "answered", summary: "Claude declined this one." }, messages, inputTokens, outputTokens, costUsd };
    }

    const text = response.content
      .filter((block): block is Anthropic.TextBlock => block.type === "text")
      .map((block) => block.text)
      .join("")
      .trim();
    if (text.length > 0) {
      lastText = text;
      await progress.say(text);
    }

    messages.push({ role: "assistant", content: response.content });

    const calls = response.content.filter((block): block is Anthropic.ToolUseBlock => block.type === "tool_use");
    if (calls.length === 0) {
      // No tools and no pull request: it has said its piece.
      return { result: { kind: "answered", summary: lastText }, messages, inputTokens, outputTokens, costUsd };
    }

    // Every result goes back in one user message. Splitting them teaches the
    // model to stop making parallel calls.
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const call of calls) {
      let output: string;
      try {
        output = await runTool(call.name, (call.input ?? {}) as Record<string, unknown>, ctx);
      } catch (error) {
        // A failed tool is information, not a crash: let the model react to it.
        output = `That failed: ${error instanceof Error ? error.message : String(error)}`;
        progress.note(`${call.name} failed`);
      }
      results.push({ type: "tool_result", tool_use_id: call.id, content: output });
    }
    messages.push({ role: "user", content: results });

    if (ctx.finished?.kind === "shipped") {
      return {
        result: { kind: "shipped", number: ctx.finished.number, url: ctx.finished.url, summary: lastText },
        messages,
        inputTokens,
        outputTokens,
        costUsd,
      };
    }
    if (ctx.finished?.kind === "asked") {
      return { result: { kind: "asked", question: ctx.finished.question }, messages, inputTokens, outputTokens, costUsd };
    }
  }

  return {
    result: { kind: "exhausted", summary: `Stopped after ${MAX_TURNS} turns without finishing.` },
    messages,
    inputTokens,
    outputTokens,
    costUsd,
  };
}
