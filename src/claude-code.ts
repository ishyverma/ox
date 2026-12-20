/**
 * The second engine: Claude Code does the work.
 *
 * Instead of calling the Messages API with ox's own tools, ox hands the task to
 * the official `claude` CLI on this machine, which signs in the way it always
 * does (a Claude subscription included). It works in a local clone, so it can
 * read files fast and run the repository's own checks. ox keeps everything
 * else: what it recalls beforehand, how the pull request is opened (through
 * the same REST calls, with the same trailer), and the notes it writes down.
 *
 * Claude Code is asked to finish with one <ox>{…}</ox> block saying what
 * happened; ox reads the changed files from the clone and does the rest.
 */
import { execFile, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { briefing, type Progress, type RunInput, type RunOutput } from "./agent.js";
import type { Change, GitHub } from "./github.js";
import type { MemoryStore } from "./memory/store.js";
import { KINDS, runTool, type ToolContext } from "./tools.js";

const exec = promisify(execFile);
/** Claude Code gets this long before ox gives up on it. */
const LIMIT_MS = 20 * 60_000;

export interface ClaudeCodeOptions {
  /** "owner/name" on GitHub. */
  slug: string;
  token: string;
  /** Where clones live, one per repository. */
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
}

/** What Claude Code is told, on top of its own system prompt. */
export const INSTRUCTIONS = `You are working for ox, a coding agent the owner messages from a chat app.
You are in a clone of the repository on the owner's laptop, on a scratch branch.

- Do the task by editing files here. Keep the change as small as the task needs.
- Run the repository's own checks if they are quick (tests, type checks, lint) and say what passed.
- Do not commit, push, create branches or open pull requests yourself: ox does that from the files you leave changed.
- Never delete files; ox can only add and edit.
- If the task is ambiguous enough that two sensible people would do different things, change nothing and ask.
- Never write a credential into a file or a note.

When you are done, end your reply with exactly one block, the last thing you write:
<ox>{"action": "pr" | "ask" | "answer" | "give_up", ...}</ox>
For "pr": "title" (short, imperative), "body" (what you changed, what you checked, what you could not verify), "branch" (short kebab-case), "summary" (one or two sentences for the owner), optionally "draft": true.
For "ask": "question". For "answer" (no change was needed): "summary". For "give_up": "summary" saying why.
Always add "notes": things worth knowing next time in this repository, each {"kind", "subject", "body"} with kind one of ${KINDS.join(", ")}. A command you ran, where something lives, a convention you inferred, a mistake you made. Not the task itself. [] if nothing.`;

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

/** Paths Claude Code changed or added in the clone, as `git status` sees them. */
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

/** A clean checkout of `ref`, reusing the clone from last time. */
async function checkout(options: ClaudeCodeOptions, ref: string): Promise<string> {
  const dir = join(options.workDir, options.slug.replace("/", "__"));
  if (!existsSync(join(dir, ".git"))) {
    mkdirSync(options.workDir, { recursive: true });
    await git(options.workDir, ["clone", "--quiet", `https://github.com/${options.slug}.git`, dir], options.token);
  }
  await git(dir, ["fetch", "--quiet", "origin", ref], options.token);
  await git(dir, ["checkout", "--quiet", "--force", "-B", "ox-work", "FETCH_HEAD"], options.token);
  // Leave ignored files (installed dependencies, build output) so checks stay fast.
  await git(dir, ["clean", "--quiet", "-fd"], options.token);
  return dir;
}

interface Run {
  text: string;
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
}

/** Runs `claude -p` in the clone and follows its stream of events. */
function claude(dir: string, prompt: string, options: ClaudeCodeOptions, progress: Progress): Promise<Run> {
  const args = [
    "-p",
    prompt,
    "--output-format",
    "stream-json",
    "--verbose",
    "--no-session-persistence",
    "--permission-mode",
    "acceptEdits",
    "--append-system-prompt",
    INSTRUCTIONS,
    "--disallowedTools",
    "Bash(git commit:*)",
    "Bash(git push:*)",
    "Bash(git checkout:*)",
    "Bash(git reset:*)",
    "Bash(rm:*)",
    "Bash(gh:*)",
    ...(options.model ? ["--model", options.model] : []),
  ];
  return new Promise((resolve, reject) => {
    // The API key, if one is set, would make Claude Code bill it instead of the subscription.
    const env = { ...process.env };
    delete env.ANTHROPIC_API_KEY;
    const child = spawn(options.bin ?? "claude", args, { cwd: dir, env, stdio: ["ignore", "pipe", "pipe"] });
    const timer = setTimeout(() => child.kill("SIGTERM"), LIMIT_MS);
    let buffer = "";
    let stderr = "";
    let final: Run | undefined;
    let lastText = "";
    child.stdout.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      let nl: number;
      while ((nl = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line) continue;
        let event: Record<string, unknown>;
        try {
          event = JSON.parse(line) as Record<string, unknown>;
        } catch {
          continue;
        }
        if (event.type === "assistant") {
          const content = ((event.message as { content?: unknown[] } | undefined)?.content ?? []) as Record<string, unknown>[];
          for (const block of content) {
            if (block.type === "text" && typeof block.text === "string") lastText = block.text;
            if (block.type === "tool_use") {
              const input = (block.input ?? {}) as Record<string, unknown>;
              const what = input.file_path ?? input.path ?? input.pattern ?? input.command ?? "";
              progress.note(`${String(block.name).toLowerCase()} ${String(what).replace(dir + "/", "").slice(0, 80)}`.trim());
            }
          }
        }
        if (event.type === "result") {
          const usage = (event.usage ?? {}) as Record<string, number>;
          final = {
            text: typeof event.result === "string" ? event.result : lastText,
            costUsd: typeof event.total_cost_usd === "number" ? event.total_cost_usd : 0,
            inputTokens: (usage.input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0),
            outputTokens: usage.output_tokens ?? 0,
          };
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
  const dir = await checkout(options, input.ref);
  progress.note(`working in a clone of ${options.slug} at ${input.ref}`);

  const prompt = `${briefing(input.repo, input.recalled, input.corrections)}\n\n---\n\nTask: ${input.task}`;
  const run = await claude(dir, prompt, options, progress);
  // Nothing is billed per task on a subscription, so nothing counts against the daily budget.
  // (Claude Code's own estimate is what the same work would cost on the API.)
  const done = { messages: [], inputTokens: run.inputTokens, outputTokens: run.outputTokens, costUsd: 0 };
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
    ...(input.followUp === undefined ? {} : { followUp: input.followUp }),
    onNote: progress.note,
  };
  for (const note of verdict?.notes ?? []) {
    await runTool("remember", { kind: note.kind, subject: note.subject, body: note.body }, ctx);
  }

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
    ctx.staged.set(entry.path, { path: entry.path, content: content.toString("utf8") });
  }
  if (ctx.staged.size === 0) {
    return { ...done, result: { kind: "answered", summary: verdict.summary ?? "Claude Code said it changed something, but no file changed." } };
  }
  progress.note(`${ctx.staged.size} file(s) changed`);
  const footer = "\n\n---\nMade by ox through Claude Code, on the owner's laptop.";
  await runTool(
    "open_pull_request",
    { title: verdict.title ?? input.task.slice(0, 70), body: (verdict.body ?? said) + footer, branch_slug: verdict.branch ?? "task", ...(verdict.draft ? { draft: true } : {}) },
    ctx,
  );
  const finished = ctx.finished;
  if (finished?.kind !== "shipped") throw new Error("The pull request could not be opened.");
  return { ...done, result: { kind: "shipped", number: finished.number, url: finished.url, summary: verdict.summary ?? said } };
}
