/**
 * The message that says what ox is doing while it works.
 *
 * Where the chat app lets a message be edited (Telegram, Slack, Discord,
 * GitHub), it is one message that updates in place:
 *
 *   Working on it · 1m 12s
 *   Read cron.ts and cron.test.ts
 *   Ran the tests
 *   → Changing cron.ts
 *   The count is pluralised by hand; switching to the plural() helper.
 *
 * WhatsApp can't edit, so there it sends a short new message only when ox
 * reaches a new conclusion, and not more than once every 40 seconds.
 */
import type { Channel } from "./channels/channel.js";
import { took } from "./text.js";

/** A step in the present tense, and how it reads once done. */
const PAST: Record<string, string> = {
  Reading: "Read",
  Changing: "Changed",
  Writing: "Wrote",
  "Searching the code": "Searched the code",
  "Running the tests": "Ran the tests",
  "Running the checks": "Ran the checks",
  "Building it": "Built it",
  "Installing dependencies": "Installed dependencies",
  "Opening the pull request": "Opened the pull request",
};

interface Entry {
  /** "Reading", "Running the tests", "Running node"… */
  verb: string;
  /** Files, for verbs that take one. */
  objects: string[];
}

/** "a.ts", "a.ts and b.ts", "a.ts, b.ts and 2 more". */
function list(objects: readonly string[]): string {
  if (objects.length <= 1) return objects[0] ?? "";
  if (objects.length === 2) return `${objects[0]} and ${objects[1]}`;
  if (objects.length === 3) return `${objects[0]}, ${objects[1]} and ${objects[2]}`;
  return `${objects[0]}, ${objects[1]} and ${objects.length - 2} more`;
}

export class Activity {
  readonly entries: Entry[] = [];

  /** Takes a line from describeTool: "Reading cron.ts", "Running the tests". Returns true if it changed anything. */
  add(line: string): boolean {
    const match = line.match(/^(Reading|Changing|Writing) (.+)$/);
    const verb = match ? match[1]! : line;
    const object = match ? match[2]! : undefined;
    const last = this.entries[this.entries.length - 1];
    if (last && last.verb === verb) {
      if (!object || last.objects.includes(object)) return false;
      last.objects.push(object);
      return true;
    }
    // Back to something done earlier: move it to the end rather than repeat it.
    const earlier = this.entries.findIndex((entry) => entry.verb === verb);
    if (earlier >= 0) {
      const [entry] = this.entries.splice(earlier, 1);
      if (object && !entry!.objects.includes(object)) entry!.objects.push(object);
      this.entries.push(entry!);
      return true;
    }
    this.entries.push({ verb, objects: object ? [object] : [] });
    return true;
  }

  /** Lines for the status message: what's done in the past tense, the current step with an arrow. */
  lines(done = false, max = 5): string[] {
    const shown = this.entries.slice(-max);
    return shown.map((entry, i) => {
      const current = !done && i === shown.length - 1;
      const verb = current ? entry.verb : (PAST[entry.verb] ?? entry.verb.replace(/^Running /, "Ran "));
      const text = entry.objects.length ? `${verb} ${list(entry.objects)}` : verb;
      return current ? `→ ${text}` : text;
    });
  }

  /** One line for the end: "read 4 files, changed 2, ran the tests". */
  summary(): string {
    const parts: string[] = [];
    for (const entry of this.entries) {
      if (entry.verb === "Reading") parts.push(`read ${entry.objects.length} file${entry.objects.length === 1 ? "" : "s"}`);
      else if (entry.verb === "Changing" || entry.verb === "Writing") parts.push(`${entry.verb === "Changing" ? "changed" : "wrote"} ${list(entry.objects)}`);
      else if (entry.verb === "Running the tests") parts.push("ran the tests");
      else if (entry.verb === "Running the checks") parts.push("ran the checks");
    }
    return [...new Set(parts)].join(", ");
  }
}

export class StatusMessage {
  private readonly activity = new Activity();
  private readonly t0 = Date.now();
  private thought = "";
  private id: string | undefined;
  private sending: Promise<void> = Promise.resolve();
  private timer: NodeJS.Timeout | undefined;
  private lastSent = 0;
  private lastThoughtSent = "";
  private closed = false;

  constructor(
    private readonly channel: Channel,
    private readonly chat: string,
    private readonly replyTo: string,
    /** Told each message id the status lives in, so a reply to it continues the task. */
    private readonly onSent: (id: string) => void,
  ) {}

  /** Sends the first line straight away, so the owner knows ox has it. */
  start(): void {
    this.flush();
  }

  step(line: string): void {
    if (this.activity.add(line)) this.schedule();
  }

  think(sentence: string): void {
    if (!sentence || sentence === this.thought) return;
    this.thought = sentence;
    this.schedule();
  }

  /** The last update: what it did, how long it took. Waits for any edit in flight. */
  async finish(ok: boolean): Promise<void> {
    this.closed = true;
    clearTimeout(this.timer);
    const head = `${ok ? "Done" : "Stopped"} in ${took(Date.now() - this.t0)}`;
    const summary = this.activity.summary();
    if (this.channel.edit) {
      await this.sending;
      const text = summary ? `${head} · ${summary}` : head;
      if (this.id) await this.channel.edit(this.chat, this.id, text).catch(() => {});
    }
    await this.sending;
  }

  private render(): string {
    const head = `Working on it · ${took(Date.now() - this.t0)}`;
    const lines = this.activity.lines();
    return [head, ...lines, ...(this.thought ? ["", this.thought] : [])].join("\n");
  }

  private schedule(): void {
    if (this.closed || this.timer) return;
    const gap = this.channel.edit ? 2500 : 40_000;
    const wait = Math.max(0, this.lastSent + gap - Date.now());
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.flush();
    }, wait);
  }

  private flush(): void {
    if (this.closed && this.id) return;
    this.lastSent = Date.now();
    this.sending = this.sending.then(async () => {
      try {
        if (this.channel.edit) {
          const text = this.render();
          if (this.id) await this.channel.edit(this.chat, this.id, text);
          else {
            this.id = await this.channel.send(this.chat, text, this.replyTo);
            this.onSent(this.id);
          }
          return;
        }
        // No editing: a first "on it", then only new conclusions.
        if (!this.id) {
          this.id = await this.channel.send(this.chat, "On it. I'll send updates as I go.", this.replyTo);
          this.onSent(this.id);
          return;
        }
        if (this.thought && this.thought !== this.lastThoughtSent) {
          this.lastThoughtSent = this.thought;
          const current = this.activity.lines(false, 1)[0]?.replace(/^→ /, "");
          this.onSent(await this.channel.send(this.chat, current ? `${this.thought}\n(${current})` : this.thought));
        }
      } catch (error) {
        console.error(`${this.channel.name}: status update failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    });
  }
}
