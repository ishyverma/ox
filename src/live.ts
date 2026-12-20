/**
 * What a running task is doing right now: its thinking, what it says, and the
 * steps it takes, in order. Held in memory while the task runs so the
 * dashboard can stream it, and saved with the task when it ends.
 */

export type ItemKind = "think" | "say" | "step";

export interface Item {
  kind: ItemKind;
  text: string;
  /** Milliseconds since the task started. */
  at: number;
}

export interface Trace {
  startedAt: string;
  endedAt?: string;
  items: Item[];
}

/** Keeps a trace from growing without bound on a very long task. */
const MAX_ITEMS = 400;
const MAX_TEXT = 40_000;

export class Live {
  private readonly traces = new Map<string, { trace: Trace; t0: number; version: number }>();

  begin(id: string): void {
    this.traces.set(id, { trace: { startedAt: new Date().toISOString(), items: [] }, t0: Date.now(), version: 0 });
  }

  /** Streams text in: appended to the last item when it is the same kind, else a new item. */
  stream(id: string, kind: "think" | "say", delta: string): void {
    const entry = this.traces.get(id);
    if (!entry || !delta) return;
    const items = entry.trace.items;
    const last = items[items.length - 1];
    if (last && last.kind === kind) {
      if (last.text.length < MAX_TEXT) last.text += delta;
    } else if (items.length < MAX_ITEMS) {
      items.push({ kind, text: delta, at: Date.now() - entry.t0 });
    }
    entry.version += 1;
  }

  step(id: string, text: string): void {
    const entry = this.traces.get(id);
    if (!entry || items(entry).length >= MAX_ITEMS) return;
    entry.trace.items.push({ kind: "step", text, at: Date.now() - entry.t0 });
    entry.version += 1;
  }

  /** The trace as it stands, with a version that changes whenever it does. */
  get(id: string): (Trace & { version: number; running: true }) | undefined {
    const entry = this.traces.get(id);
    return entry ? { ...entry.trace, version: entry.version, running: true } : undefined;
  }

  end(id: string): Trace | undefined {
    const entry = this.traces.get(id);
    if (!entry) return undefined;
    this.traces.delete(id);
    return { ...entry.trace, endedAt: new Date().toISOString() };
  }
}

const items = (entry: { trace: Trace }) => entry.trace.items;

/** One registry for the process: the runner writes to it, the dashboard reads it. */
export const live = new Live();
