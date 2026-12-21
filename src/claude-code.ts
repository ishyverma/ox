/**
 * The second engine: Claude Code does the work.
 *
 * Instead of calling the Messages API with ox's own tools, ox hands the task to
 * the official `claude` CLI on this machine, which signs in the way it always
 * does (a Claude subscription included). ox keeps everything else: what it
 * recalls beforehand, how the pull request is opened (the same REST calls,
 * with the same trailer), and the notes it writes down.
 *
 * One conversation, one working copy and one Claude Code session: the next
 * message in a chat resumes the session in the same folder, so "now open a
 * pull request" knows what "it" is and finds the edits still there.
 *
 * Claude Code is asked to finish with one <ox>{…}</ox> block saying what
 * happened; ox reads the changed files from the working copy and does the rest.
 */
import { execFile, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { briefing, type Progress, type RunInput, type RunOutput } from "./agent.js";
import type { Change, GitHub } from "./github.js";
import { live } from "./live.js";
import type { MemoryStore } from "./memory/store.js";
import { describeTool, firstSentence } from "./text.js";
import { KINDS, runTool, type ToolContext } from "./tools.js";

const exec = promisify(execFile);
/** Claude Code gets this long before ox gives up on it. */
const LIMIT_MS = 30 * 60_000;

export interface ClaudeCodeOptions {
  /** "owner/name" on GitHub. */
  slug: string;
  token: string;
  /** Where working copies live: one base clone per repository, one worktree per conversation. */
  workDir: string;
  model?: string;
  /** The `claude` executable. */
  bin?: string;
}

export interface Verdict {
  action: "pr" | "ask" | "answer" | "give_up";
  title?: string;
  body?: string;
  branch?: string;
  summary?: string;
  question?: string;
  draft?: boolean;
  notes?: { kind: string; subject: string; body: string }[];
  /** Things to do on GitHub that aren't code: close or reopen an issue or pull request. */
  github?: { op: string; number: number }[];
}

/** What Claude Code is told, on top of its own system prompt. */
export const INSTRUCTIONS = `You are working for ox, a coding agent the owner messages from a chat app (Telegram, WhatsApp, Slack, Discord) or a GitHub comment.
You are in a working copy of the repository on the owner's laptop. Earlier messages in this conversation may already have changed files here; they are still here.

How to work:
- Understand before changing. If there is an error, a failing test or a bug report, reproduce it first: run the failing command or test and read the whole error. Find the cause in the code, not just the symptom.
- Make the smallest change that fixes the cause. Follow the conventions already in the repository.
- Then run the repository's own checks (tests, type checks, lint) and read the results. If something fails because of your change, fix it.
- Do not commit, push, create branches or open pull requests yourself: ox does that from the files you leave changed.
- Never delete files; ox can only add and edit. Never write a credential into a file or a note.
- You can't run gh or call GitHub yourself, but ox can close or reopen an issue or pull request in this repository for you: add "github": [{"op": "close" | "reopen", "number": N}] to your block and say in your summary that it's done. Never merge; that stays the owner's.
- If the owner's message is ambiguous enough that two sensible people would do different things, change nothing and ask. If they clearly want a pull request, open one ("pr").

How to talk: the owner reads your words in a chat app that shows no markdown. Write plain sentences, like a colleague texting: short, specific, no headings, no bold, no bullet symbols, no code fences, no tables. Name files and commands as plain words.

When you are done, end your reply with exactly one block, the last thing you write:
<ox>{"action": "pr" | "ask" | "answer" | "give_up", ...}</ox>
For "pr": "title" (short, imperative), "body" (markdown is fine here: it goes on GitHub; say what was wrong, what you changed, what you ran and what passed, what you could not verify), "branch" (short kebab-case), "summary" (one to three plain sentences for the owner: what was wrong and what you changed), optionally "draft": true.
For "ask": "question" (plain, one or two sentences). For "answer" (nothing to change, or a question answered): "summary" (plain). For "give_up": "summary" saying why.
Always add "notes": facts about this repository worth knowing next time, each {"kind", "subject", "body"} with kind one of ${KINDS.join(", ")}: a command that works, where something lives, a convention, a mistake you made here. Never notes about ox, Claude Code, permissions or this conversation. [] if nothing.`;

/** Pulls the last <ox>{…}</ox> block out of Claude Code's final message. */
export function verdictOf(text: string): Verdict | undefined {
  const at = text.lastIndexOf("<ox>");
  const end = text.lastIndexOf("</ox>");
  if (at < 0 || end < at) return undefined;
  try {
    const parsed = JSON.parse(text.slice(at + 4, end).trim()) as Verdict;
    return ["pr", "ask", "answer", "give_up"].includes(parsed.action) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** Paths Claude Code changed or added, from `git status --porcelain -z`. */
export function changedPaths(porcelain: string): { path: string; deleted: boolean }[] {
  const entries = porcelain.split("\0");
  const out: { path: string; deleted: boolean }[] = [];
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]!;
    if (entry.length < 4) continue;
    const code = entry.slice(0, 2);
    // A rename or copy carries its old path as the next entry; ox doesn't do renames.
    if (code.includes("R") || code.includes("C")) {
      i++;
      continue;
    }
    out.push({ path: entry.slice(3), deleted: code.includes("D") });
  }
  return out;
}

/** Git with the token in the environment, never in a URL or on the command line. */
function git(dir: string, args: string[], token: string) {
  const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
  return exec("git", args, {
    cwd: dir,
    maxBuffer: 64 * 1024 * 1024,
    env: {
      ...process.env,
      GIT_TERMINAL_PROMPT: "0",
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
      GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basic}`,
    },
  });
}

/** Safe as a folder name. */
const folder = (text: string) => text.replace(/[^a-zA-Z0-9_-]+/g, "_");

/**
 * The conversation's working copy. The first message makes it, a worktree of
 * the repository's base clone at `ref`; later messages find it as it was left.
 */
async function workingCopy(options: ClaudeCodeOptions, conversation: string, ref: string): Promise<{ dir: string; fresh: boolean }> {
  const root = join(options.workDir, folder(options.slug));
  const base = join(root, "_base");
  const dir = join(root, folder(conversation));
  if (existsSync(join(dir, ".git"))) return { dir, fresh: false };
  if (!existsSync(join(base, ".git"))) {
    mkdirSync(root, { recursive: true });
    await git(root, ["clone", "--quiet", `https://github.com/${options.slug}.git`, base], options.token);
  }
  await git(base, ["fetch", "--quiet", "origin", ref], options.token);
  await git(base, ["worktree", "prune"], options.token);
  await git(base, ["worktree", "add", "--quiet", "--force", "-B", `ox-${folder(conversation)}`, dir, "FETCH_HEAD"], options.token);
  return { dir, fresh: true };
}

/**
 * Brings a conversation's working copy up to `ref`: the pull request may have
 * been merged, or pushed to, since the last message, and ox pushes whole files,
 * so an old copy would undo someone's newer work. Unshipped edits are left
 * exactly as they are. Returns whether the files changed.
 */
export async function catchUp(dir: string, ref: string, token: string): Promise<boolean> {
  const { stdout: dirty } = await git(dir, ["status", "--porcelain"], token);
  if (dirty.trim()) return false;
  await git(dir, ["fetch", "--quiet", "origin", ref], token);
  const { stdout: trees } = await git(dir, ["rev-parse", "HEAD^{tree}", "FETCH_HEAD^{tree}"], token);
  const [here, there] = trees.trim().split("\n");
  await git(dir, ["reset", "--quiet", "--hard", "FETCH_HEAD"], token);
  return here !== there;
}

interface Run {
  text: string;
  sessionId?: string;
  inputTokens: number;
  outputTokens: number;
}

/** Runs `claude -p` in the working copy and follows its stream of events. */
function claude(dir: string, prompt: string, resume: string | undefined, options: ClaudeCodeOptions, episodeId: string, progress: Progress): Promise<Run> {
  const args = [
    "-p",
    prompt,
    "--output-format",
    "stream-json",
    "--verbose",
    "--include-partial-messages",
    "--permission-mode",
    "acceptEdits",
    "--allowedTools",
    "Bash",
    "Read",
    "Edit",
    "MultiEdit",
    "Write",
    "Glob",
    "Grep",
    "--disallowedTools",
    "Bash(git commit:*)",
    "Bash(git push:*)",
    "Bash(git checkout:*)",
    "Bash(git switch:*)",
    "Bash(git reset:*)",
    "Bash(git rebase:*)",
    "Bash(git worktree:*)",
    "Bash(rm -rf:*)",
    "Bash(gh:*)",
    "--append-system-prompt",
    INSTRUCTIONS,
    ...(resume ? ["--resume", resume] : []),
    ...(options.model ? ["--model", options.model] : []),
  ];
  return new Promise((resolve, reject) => {
    // An API key in the environment would make Claude Code bill it instead of the plan.
    const env = { ...process.env };
    delete env.ANTHROPIC_API_KEY;
    const child = spawn(options.bin ?? "claude", args, { cwd: dir, env, stdio: ["ignore", "pipe", "pipe"] });
    const timer = setTimeout(() => child.kill("SIGTERM"), LIMIT_MS);
    let buffer = "";
    let stderr = "";
    let final: Run | undefined;
    let lastText = "";
    let sessionId: string | undefined;

    const handle = (event: Record<string, unknown>) => {
      if (typeof event.session_id === "string") sessionId = event.session_id;
      if (event.type === "stream_event") {
        const inner = (event.event ?? {}) as Record<string, unknown>;
        if (inner.type === "content_block_delta") {
          const delta = (inner.delta ?? {}) as Record<string, unknown>;
          if (delta.type === "thinking_delta" && typeof delta.thinking === "string") live.stream(episodeId, "think", delta.thinking);
          if (delta.type === "text_delta" && typeof delta.text === "string") live.stream(episodeId, "say", delta.text);
        }
        return;
      }
      if (event.type === "assistant") {
        const content = ((event.message as { content?: unknown[] } | undefined)?.content ?? []) as Record<string, unknown>[];
        for (const block of content) {
          if (block.type === "text" && typeof block.text === "string" && block.text.trim()) {
            lastText = block.text;
            const said = block.text.replace(/<ox>[\s\S]*$/, "").trim();
            if (said) progress.thought?.(firstSentence(said));
          }
          if (block.type === "tool_use") {
            const toolInput = (block.input ?? {}) as Record<string, unknown>;
            const line = describeTool(String(block.name), toolInput, dir);
            const raw = String(toolInput.command ?? toolInput.file_path ?? toolInput.pattern ?? "").replace(`${dir}/`, "");
            live.step(episodeId, line ?? `${String(block.name)} ${raw.slice(0, 120)}`.trim());
            if (line) progress.activity?.(line);
            progress.note(`${String(block.name).toLowerCase()} ${raw.slice(0, 80)}`.trim());
          }
        }
        return;
      }
      if (event.type === "result") {
        const usage = (event.usage ?? {}) as Record<string, number>;
        final = {
          text: typeof event.result === "string" && event.result.trim() ? event.result : lastText,
          ...(sessionId ? { sessionId } : {}),
          inputTokens: (usage.input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0),
          outputTokens: usage.output_tokens ?? 0,
        };
      }
    };

    child.stdout.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      let nl: number;
      while ((nl = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line) continue;
        try {
          handle(JSON.parse(line) as Record<string, unknown>);
        } catch {
          // A line that isn't JSON is Claude Code talking to a terminal; ignore it.
        }
      }
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr = (stderr + chunk.toString("utf8")).slice(-2000);
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(new Error(`Couldn't start Claude Code (${error.message}). Is \`claude\` installed and signed in?`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (final) resolve(final);
      else reject(new Error(`Claude Code stopped (exit ${code ?? "killed"}) without finishing. ${stderr.trim().split("\n").pop() ?? ""}`.trim()));
    });
  });
}

export async function runClaudeCode(
  github: GitHub,
  memories: MemoryStore,
  input: RunInput,
  progress: Progress,
  options: ClaudeCodeOptions,
): Promise<RunOutput> {
  const conversation = input.conversationId ?? input.episodeId;
  const { dir, fresh } = await workingCopy(options, conversation, input.ref);
  const moved = !fresh && (await catchUp(dir, input.ref, options.token));
  progress.note(fresh ? `new working copy of ${options.slug} at ${input.ref}` : `same working copy as before${moved ? `, brought up to ${input.ref}` : ""}`);

  // A resumed session already has the briefing and everything said so far.
  const resume = fresh ? undefined : input.resume;
  const since = moved ? `(The working copy is now at the latest ${input.ref}, so files may differ from what you remember. Look again before you edit.)\n\n` : "";
  const prompt = resume ? since + input.task : `${briefing(input.repo, input.recalled, input.corrections)}\n\n---\n\nTask: ${input.task}`;
  const run = await claude(dir, prompt, resume, options, input.episodeId, progress);
  // Nothing is billed per task on a plan, so nothing counts against the daily budget.
  const done = {
    messages: [],
    inputTokens: run.inputTokens,
    outputTokens: run.outputTokens,
    costUsd: 0,
    ...(run.sessionId ? { sessionId: run.sessionId } : {}),
  };
  const verdict = verdictOf(run.text);
  const said = run.text.replace(/<ox>[\s\S]*<\/ox>/, "").trim();

  const ctx: ToolContext = {
    github,
    memories,
    repo: input.repo,
    slug: options.slug,
    ref: input.ref,
    episodeId: input.episodeId,
    staged: new Map<string, Change>(),
    footer: "Opened by [ox](https://github.com/ishyverma/ox) through Claude Code, on its owner's laptop. Any tests it ran are described above.",
    ...(input.followUp === undefined ? {} : { followUp: input.followUp }),
    onNote: progress.note,
  };
  for (const note of verdict?.notes ?? []) {
    await runTool("remember", { kind: note.kind, subject: note.subject, body: note.body }, ctx);
  }
  // Closing or reopening, on the owner's word. Merging is never one of these.
  const failed: string[] = [];
  for (const step of verdict?.github ?? []) {
    const state = step.op === "close" ? "closed" : step.op === "reopen" ? "open" : undefined;
    if (!state || !Number.isInteger(step.number) || step.number <= 0) continue;
    try {
      await github.setState(options.slug, step.number, state);
      progress.note(`${step.op}d #${step.number}`);
      live.step(input.episodeId, `${step.op === "close" ? "Closed" : "Reopened"} #${step.number} on GitHub`);
    } catch (error) {
      failed.push(`I couldn't ${step.op} #${step.number}: ${error instanceof Error ? error.message.split(":")[0] : String(error)}.`);
    }
  }
  if (failed.length && verdict) verdict.summary = `${verdict.summary ?? ""} ${failed.join(" ")}`.trim();

  if (!verdict) {
    return { ...done, result: { kind: "answered", summary: said.slice(-1500) || "Claude Code finished without saying what it did." } };
  }
  if (verdict.action === "ask") return { ...done, result: { kind: "asked", question: verdict.question ?? said } };
  if (verdict.action === "answer") return { ...done, result: { kind: "answered", summary: verdict.summary ?? said } };
  if (verdict.action === "give_up") return { ...done, result: { kind: "exhausted", summary: verdict.summary ?? "Claude Code gave up." } };

  const { stdout } = await git(dir, ["status", "--porcelain", "-z", "--untracked-files=all"], options.token);
  for (const entry of changedPaths(stdout)) {
    if (entry.deleted) continue;
    const content = readFileSync(join(dir, entry.path));
    if (content.includes(0)) continue; // a binary file; the REST path carries text only
    // Keep a script runnable: the executable bit travels with the file.
    const executable = (statSync(join(dir, entry.path)).mode & 0o111) !== 0;
    ctx.staged.set(entry.path, { path: entry.path, content: content.toString("utf8"), ...(executable ? { executable: true } : {}) });
  }
  if (ctx.staged.size === 0) {
    return { ...done, result: { kind: "answered", summary: verdict.summary ?? "There was nothing to change, so there is no pull request." } };
  }
  progress.note(`${ctx.staged.size} file(s) changed`);
  progress.activity?.("Opening the pull request");
  await runTool(
    "open_pull_request",
    { title: verdict.title ?? input.task.slice(0, 70), body: verdict.body ?? said, branch_slug: verdict.branch ?? "task", ...(verdict.draft ? { draft: true } : {}) },
    ctx,
  );
  const finished = ctx.finished;
  if (finished?.kind !== "shipped") throw new Error("The pull request could not be opened.");
  // Settle what was shipped into the working copy, so the next message's changes are only its own.
  await git(dir, ["add", "-A"], options.token);
  await git(dir, ["-c", "user.name=ox", "-c", "user.email=ox@localhost", "commit", "--quiet", "--no-verify", "-m", `ox: shipped in ${finished.url}`], options.token).catch(() => undefined);
  return { ...done, result: { kind: "shipped", number: finished.number, url: finished.url, summary: verdict.summary ?? said } };
}
