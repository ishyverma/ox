/**
 * Words for people, not for a markdown renderer.
 *
 * Telegram, WhatsApp, Slack and Discord each show markdown differently, and
 * most show `**this**` as asterisks. Whatever the model writes goes through
 * `plain` before it reaches a chat, and tool calls are told as short sentences.
 */

/** Markdown turned into plain, readable text. Code keeps its words; links keep their address. */
export function plain(text: string): string {
  // Split on fenced blocks: the code in them is kept exactly as written, since
  // "# install" there is a comment, not a heading. Only the fence lines go.
  return text
    .split(/^(```[^\n]*\n[\s\S]*?^```[^\n]*$)/m)
    .map((part, index) => (index % 2 === 1 ? part.replace(/^```[^\n]*\n/, "").replace(/\n?```[^\n]*$/, "") : prose(part)))
    .join("")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function prose(text: string): string {
  return (
    text
      // A fence that was never closed.
      .replace(/^```[^\n]*\n?/gm, "")
      // Headings become ordinary lines.
      .replace(/^#{1,6}\s+/gm, "")
      // Quotes lose their marker.
      .replace(/^>\s?/gm, "")
      // Bullets become a dot; numbered lists stay as they are.
      .replace(/^(\s*)[-*+]\s+/gm, "$1• ")
      // Links: "text (address)", or just the address when they are the same.
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label: string, url: string) => (label === url ? url : `${label} (${url})`))
      // Bold, italics, strike, inline code.
      .replace(/\*\*([^*\n]+)\*\*/g, "$1")
      .replace(/__([^_\n]+)__/g, "$1")
      .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, "$1$2")
      .replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,!?:;]|$)/g, "$1$2")
      .replace(/~~([^~\n]+)~~/g, "$1")
      .replace(/`([^`\n]+)`/g, "$1")
      // Horizontal rules and tables' divider rows.
      .replace(/^\s*([-*_])\1{2,}\s*$/gm, "")
      .replace(/^\|?[\s:|-]+\|[\s:|-]*$/gm, "")
      .replace(/^\|(.*)\|$/gm, (_, row: string) => row.split("|").map((cell) => cell.trim()).join(" · "))
  );
}

/** The last path segment, so a chat line says "cron.ts", not the whole tree. */
const base = (path: string) => path.split("/").filter(Boolean).pop() ?? path;

/**
 * A tool call told as a short sentence, or undefined when it isn't worth
 * telling (looking at git history, listing a folder).
 */
export function describeTool(name: string, input: Record<string, unknown>, cwd = ""): string | undefined {
  const path = String(input.file_path ?? input.path ?? "").replace(cwd ? `${cwd}/` : "\0", "");
  switch (name) {
    case "Read":
      return path ? `Reading ${base(path)}` : undefined;
    case "Edit":
    case "MultiEdit":
      return path ? `Changing ${base(path)}` : undefined;
    case "Write":
      return path ? `Writing ${base(path)}` : undefined;
    case "Grep":
    case "Glob":
      return "Searching the code";
    case "Bash": {
      const command = String(input.command ?? "").trim();
      const first = command.split(/\s+/)[0] ?? "";
      if (/\b(test|vitest|jest|pytest|mocha|go test|cargo test)\b/.test(command)) return "Running the tests";
      if (/\b(tsc|typecheck|check|lint|eslint|ruff|mypy|clippy)\b/.test(command)) return "Running the checks";
      if (/\b(build|compile)\b/.test(command)) return "Building it";
      if (/\b(install|add)\b/.test(command) && /\b(npm|pnpm|yarn|pip|cargo|bun)\b/.test(command)) return "Installing dependencies";
      if (["git", "ls", "cat", "head", "tail", "sed", "find", "wc", "pwd", "echo"].includes(first)) return undefined;
      return `Running ${first}`;
    }
    default:
      return undefined;
  }
}

/** The first sentence of what the model said, short enough for a status line. */
export function firstSentence(text: string, max = 160): string {
  const flat = plain(text).replace(/\s+/g, " ").trim();
  const end = flat.search(/[.!?](\s|$)/);
  const sentence = end > 0 ? flat.slice(0, end + 1) : flat;
  return sentence.length > max ? `${sentence.slice(0, max - 1)}…` : sentence;
}

/** "45s", "3m", "1h 4m". */
export function took(ms: number): string {
  const s = Math.max(1, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60 ? `${s % 60}s` : ""}`.trim();
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

/** What a colleague says when they pick something up: short, a little different each time. */
export function onIt(seed: string, continuing: boolean): string {
  const fresh = ["On it.", "On it, give me a few minutes.", "Looking into it now.", "Got it, I'll take a look.", "Sure, starting on that now."];
  const more = ["Got it.", "Okay, on it.", "Sure, doing that now.", "Makes sense, on it."];
  const pool = continuing ? more : fresh;
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) | 0;
  return pool[Math.abs(h) % pool.length]!;
}
