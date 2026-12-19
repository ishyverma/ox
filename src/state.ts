/**
 * Which chat message belongs to which session, kept on disk so a restart
 * doesn't orphan a task you're in the middle of.
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";

export interface Task {
  sessionId: string;
  repo: string;
  /** The bot message a reply attaches to, so replies continue the right task. */
  anchorMessageId: number;
  startedAt: string;
}

interface Stored {
  version: 1;
  /** Keyed by chat, then by the bot message that anchors the task. */
  tasks: Record<string, Task>;
  /** The newest task per chat, used when a message isn't a reply. */
  latest: Record<string, string>;
}

const empty: Stored = { version: 1, tasks: {}, latest: {} };

export class State {
  private data: Stored;

  constructor(private readonly path: string) {
    this.data = read(path);
  }

  private save(): void {
    // Write beside the file then move it, so a crash can't leave half a file.
    const temp = `${this.path}.tmp`;
    writeFileSync(temp, `${JSON.stringify(this.data, null, 2)}\n`);
    renameSync(temp, this.path);
  }

  remember(chatId: number, task: Task): void {
    this.data.tasks[key(chatId, task.anchorMessageId)] = task;
    this.data.latest[String(chatId)] = key(chatId, task.anchorMessageId);
    this.save();
  }

  /** The task a reply refers to, or the newest one in the chat. */
  find(chatId: number, replyTo?: number): Task | undefined {
    if (replyTo !== undefined) {
      const exact = this.data.tasks[key(chatId, replyTo)];
      if (exact) return exact;
    }
    const latest = this.data.latest[String(chatId)];
    return latest ? this.data.tasks[latest] : undefined;
  }

  /** Moves a task's anchor to the bot's newest message, so replies keep working. */
  reanchor(chatId: number, task: Task, messageId: number): void {
    delete this.data.tasks[key(chatId, task.anchorMessageId)];
    this.remember(chatId, { ...task, anchorMessageId: messageId });
  }

  forget(chatId: number, task: Task): void {
    delete this.data.tasks[key(chatId, task.anchorMessageId)];
    if (this.data.latest[String(chatId)] === key(chatId, task.anchorMessageId)) {
      delete this.data.latest[String(chatId)];
    }
    this.save();
  }
}

const key = (chatId: number, messageId: number) => `${chatId}:${messageId}`;

function read(path: string): Stored {
  if (!existsSync(path)) return structuredClone(empty);
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as Stored;
    if (parsed.version !== 1) return structuredClone(empty);
    return { version: 1, tasks: parsed.tasks ?? {}, latest: parsed.latest ?? {} };
  } catch {
    // A corrupt state file costs you thread continuity, not your work: start over.
    return structuredClone(empty);
  }
}
