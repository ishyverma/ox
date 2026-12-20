/** Reading a chat message: which repository, and what the task is. */

export interface Parsed {
  kind: "task" | "command";
  /** For a command, its name without the slash. */
  command?: string;
  /** Short name of the repository the task names, if it named one. */
  repo?: string;
  /** The task text, with any repository prefix removed. */
  text: string;
}

/**
 * A message may name its repository first, as "dply: fix the flaky test" or
 * "dply fix the flaky test". Anything else is the task itself.
 */
export function parseMessage(raw: string, repos: readonly string[]): Parsed {
  const text = raw.trim();
  // "/status" everywhere, and "!status" because Slack keeps "/" for itself.
  const command = text.match(/^[/!]([a-z_]+)(?:@\S+)?\s*(.*)$/is);
  if (command) {
    return { kind: "command", command: command[1]!.toLowerCase(), text: (command[2] ?? "").trim() };
  }

  const known = new Set(repos.map((name) => name.toLowerCase()));
  // "repo:" and "repo " both read as naming a repository, but only when it exists.
  const prefix = text.match(/^([A-Za-z0-9._-]+)\s*:\s*([\s\S]+)$/) ?? text.match(/^([A-Za-z0-9._-]+)\s+([\s\S]+)$/);
  if (prefix) {
    const name = prefix[1]!.toLowerCase();
    if (known.has(name)) return { kind: "task", repo: name, text: prefix[2]!.trim() };
  }
  return { kind: "task", text };
}

/** A short, human title for the session list, from the first line of the task. */
export function titleOf(text: string): string {
  const line = text.split("\n").map((part) => part.trim()).find(Boolean) ?? "task";
  return line.length > 80 ? `${line.slice(0, 79)}…` : line;
}

/** Turns a task into a branch-safe slug, used only for the fallback title. */
export function slugOf(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40)
      .replace(/-+$/, "") || "task"
  );
}
