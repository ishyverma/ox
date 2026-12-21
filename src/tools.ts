/**
 * The tools the model may call. There is no sandbox, so each one is either a
 * GitHub request or a memory operation — nothing executes on this machine.
 *
 * `recall` and `remember` are deliberately first-class tools rather than
 * something the harness does behind the model's back. The model decides what
 * is worth keeping, which is both better and visible: every write shows up in
 * the dashboard with the task that caused it.
 */
import type Anthropic from "@anthropic-ai/sdk";
import type { GitHub, Change } from "./github.js";
import type { MemoryStore, Kind } from "./memory/store.js";

export const KINDS: readonly Kind[] = ["command", "layout", "convention", "rule", "mistake", "playbook"];

export const TOOLS: Anthropic.Tool[] = [
  {
    name: "list_files",
    description:
      "List the files in the repository. Start here: one call shows the whole layout. Optionally filter to paths containing a substring.",
    input_schema: {
      type: "object",
      properties: { contains: { type: "string", description: "Only paths containing this text." } },
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: "read_file",
    description: "Read one file. Read before you change anything; never edit a file you have not read in this task.",
    input_schema: {
      type: "object",
      properties: { path: { type: "string", description: "Path from the repository root." } },
      required: ["path"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: "search_code",
    description: "Search the repository's code for a string. Use when you do not know which file holds something.",
    input_schema: {
      type: "object",
      properties: { query: { type: "string" } },
      required: ["query"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: "propose_change",
    description:
      "Stage the complete new contents of one file. Call once per file. Nothing is pushed until open_pull_request. Staging the same path twice replaces the earlier version.",
    input_schema: {
      type: "object",
      properties: {
        path: { type: "string" },
        content: { type: "string", description: "The entire file as it should end up. Not a diff." },
        why: { type: "string", description: "One line: why this edit." },
      },
      required: ["path", "content", "why"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: "open_pull_request",
    description:
      "Open a pull request with everything staged so far. The last thing you do. Say in the body what you changed and what you could not verify.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string" },
        body: { type: "string" },
        branch_slug: { type: "string", description: "Short kebab-case name for the branch, no prefix." },
        draft: { type: "boolean", description: "True when you are unsure and want a human to look before merging." },
      },
      required: ["title", "body", "branch_slug"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: "recall",
    description:
      "Search what you already know about this repository. The most relevant notes are given to you before you start, so use this only to look for something specific they did not cover.",
    input_schema: {
      type: "object",
      properties: { about: { type: "string" } },
      required: ["about"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: "remember",
    description:
      "Write down something worth knowing next time: a command you actually ran, where something lives, a convention you had to infer, a rule the owner gave you, or a mistake you made. Not the task itself, not a summary, not anything already written in the repository. Never a credential.",
    input_schema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: [...KINDS] },
        subject: { type: "string", description: "A few words. Writing to the same subject replaces the old note." },
        body: { type: "string", description: "One or two sentences. Specific enough to act on." },
      },
      required: ["kind", "subject", "body"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: "give_up",
    description:
      "Stop and ask. Use when the task is ambiguous enough that two sensible people would do different things, when you need something you have not been given, or when what you found contradicts what the task assumed. A question costs the owner ten seconds; a wrong pull request costs them a review and a revert.",
    input_schema: {
      type: "object",
      properties: { question: { type: "string", description: "What you need to know, in one or two sentences." } },
      required: ["question"],
      additionalProperties: false,
    },
    strict: true,
  },
];

export interface ToolContext {
  github: GitHub;
  memories: MemoryStore;
  /** The short name ox knows the repository by; notes are filed under it. */
  repo: string;
  /** "owner/name" on GitHub. Falls back to `repo` when they are the same. */
  slug?: string;
  ref: string;
  episodeId: string;
  staged: Map<string, Change>;
  /** Set when this task follows up an open pull request: ox pushes to its branch instead of opening another. */
  followUp?: { number: number; url: string; branch: string };
  /** Replaces the pull request's closing line, which otherwise says no tests were run. */
  footer?: string;
  /** Set when the model opened a pull request or gave up: the loop then ends. */
  finished?: { kind: "shipped"; number: number; url: string } | { kind: "asked"; question: string };
  onNote(line: string): void;
}

/** Runs one tool call and returns what the model should see. */
export async function runTool(name: string, input: Record<string, unknown>, ctx: ToolContext): Promise<string> {
  const on = ctx.slug ?? ctx.repo;
  switch (name) {
    case "list_files": {
      const contains = typeof input.contains === "string" ? input.contains.toLowerCase() : undefined;
      const entries = await ctx.github.tree(on, ctx.ref);
      const files = entries
        .filter((entry) => entry.type === "blob")
        .map((entry) => entry.path)
        .filter((path) => contains === undefined || path.toLowerCase().includes(contains));
      if (files.length === 0) return "No files match.";
      // A big repository would otherwise fill the context with a directory listing.
      const shown = files.slice(0, 400);
      return `${shown.join("\n")}${files.length > shown.length ? `\n… and ${files.length - shown.length} more` : ""}`;
    }

    case "read_file": {
      const path = String(input.path);
      // Prefer the staged version: the model should see its own edits.
      const staged = ctx.staged.get(path);
      if (staged) return `(as you staged it)\n${staged.content}`;
      const text = await ctx.github.readFile(on, path, ctx.ref);
      ctx.onNote(`read ${path}`);
      return text.length > 100_000 ? `${text.slice(0, 100_000)}\n… truncated` : text;
    }

    case "search_code": {
      const paths = await ctx.github.searchCode(on, String(input.query));
      return paths.length === 0 ? "Nothing found." : paths.join("\n");
    }

    case "propose_change": {
      const path = String(input.path);
      ctx.staged.set(path, { path, content: String(input.content) });
      ctx.onNote(`staged ${path}`);
      return `Staged ${path}. ${ctx.staged.size} file(s) ready. Call open_pull_request when done.`;
    }

    case "open_pull_request": {
      if (ctx.staged.size === 0) return "Nothing is staged, so there is no change to open. Use propose_change first, or give_up.";
      if (ctx.followUp) {
        // A reply about an open pull request updates it: one more commit, same review.
        await ctx.github.pushToBranch({
          repo: on,
          branch: ctx.followUp.branch,
          message: String(input.title),
          changes: [...ctx.staged.values()],
        });
        ctx.finished = { kind: "shipped", number: ctx.followUp.number, url: ctx.followUp.url };
        ctx.onNote(`pushed to ${ctx.followUp.branch}`);
        return `Pushed a commit to ${ctx.followUp.url}. The title and body you gave were used as the commit message only.`;
      }
      const slug = String(input.branch_slug)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 40);
      const pull = await ctx.github.openPullRequest({
        ...(ctx.footer ? { footer: ctx.footer } : {}),
        repo: on,
        branch: `ox/${slug || "task"}-${Date.now().toString(36).slice(-4)}`,
        base: ctx.ref,
        message: String(input.title),
        title: String(input.title),
        body: String(input.body),
        changes: [...ctx.staged.values()],
        ...(input.draft === true ? { draft: true } : {}),
      });
      ctx.finished = { kind: "shipped", number: pull.number, url: pull.url };
      return `Opened ${pull.url}`;
    }

    case "recall": {
      const found = ctx.memories.recall(ctx.repo, String(input.about), 6);
      if (found.length === 0) return "Nothing recorded about that yet.";
      return found.map((memory) => `[${memory.kind}] ${memory.subject}: ${memory.body}`).join("\n");
    }

    case "remember": {
      const kind = String(input.kind) as Kind;
      if (!KINDS.includes(kind)) return `"${kind}" is not a kind. Use one of: ${KINDS.join(", ")}.`;
      const saved = ctx.memories.save({
        repo: ctx.repo,
        kind,
        subject: String(input.subject),
        body: String(input.body),
        sourceId: ctx.episodeId,
      });
      ctx.onNote(`learned: ${saved.subject}`);
      return `Noted under "${saved.subject}".`;
    }

    case "give_up": {
      ctx.finished = { kind: "asked", question: String(input.question) };
      return "Understood. Stopping and asking.";
    }

    default:
      return `There is no tool called ${name}.`;
  }
}
