/**
 * Slack as a channel, over Socket Mode: Slack opens a WebSocket to ox rather
 * than ox exposing a URL to Slack, which is what lets a laptop run the bot.
 *
 * Two tokens. The app-level token (xapp-) opens the socket; the bot token
 * (xoxb-) speaks. ox subscribes to message.im only: direct messages to the
 * bot, from one owner. Like the other channels it uses no SDK.
 *
 * Slack's slash commands are claimed by the Slack client before a message is
 * sent, so in Slack the commands are typed with "!" instead: !status, !memory.
 */
import { pause, split, type Channel, type Message } from "./channel.js";
import type { SocketLike } from "./discord.js";

const API = "https://slack.com/api";
/** Slack truncates messages past 40,000 characters and recommends far fewer. */
export const MAX_TEXT = 3900;

interface Envelope {
  type: string;
  envelope_id?: string;
  payload?: { event?: SlackEvent };
}

interface SlackEvent {
  type: string;
  channel_type?: string;
  channel: string;
  user?: string;
  bot_id?: string;
  subtype?: string;
  text?: string;
  ts: string;
  thread_ts?: string;
}

export class SlackChannel implements Channel {
  readonly name = "slack";
  readonly threaded = true;
  /** Slack resends an event it thinks went unacknowledged. Seen ids, newest last. */
  private readonly seen: string[] = [];
  /** Which thread each message ox sent belongs to, so a reply can stay in it. */
  private readonly threadOf = new Map<string, string>();
  /** The owner's latest message in each DM, for the "working on it" reaction. */
  private readonly latest = new Map<string, string>();

  constructor(
    private readonly botToken: string,
    private readonly appToken: string,
    private readonly ownerId: string,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly socket: (url: string) => SocketLike = (url) => new WebSocket(url) as unknown as SocketLike,
  ) {}

  private async call<T>(method: string, body: Record<string, unknown>, token = this.botToken): Promise<T> {
    const response = await this.fetchImpl(`${API}/${method}`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    // Slack answers 200 with ok: false for most failures, so both are checked.
    const data = (await response.json().catch(() => ({ ok: false, error: `HTTP ${response.status}` }))) as { ok: boolean; error?: string } & T;
    if (!response.ok || !data.ok) throw new Error(`Slack ${method}: ${data.error ?? response.status}`);
    return data;
  }

  async connect(): Promise<string> {
    const me = await this.call<{ user: string }>("auth.test", {});
    return `@${me.user}`;
  }

  async listen(onMessage: (message: Message) => Promise<void>, signal: AbortSignal): Promise<void> {
    let wait = 1000;
    while (!signal.aborted) {
      let ready = false;
      try {
        const { url } = await this.call<{ url: string }>("apps.connections.open", {}, this.appToken);
        ready = await this.session(url, onMessage, signal);
      } catch (error) {
        console.error(`slack: ${error instanceof Error ? error.message : String(error)}`);
      }
      if (signal.aborted) return;
      wait = ready ? 1000 : Math.min(wait * 2, 60_000);
      console.warn(`slack: socket closed, reconnecting in ${Math.round(wait / 1000)}s`);
      await pause(wait, signal);
    }
  }

  /** One socket, until Slack or the signal closes it. Resolves true if Slack said hello. */
  session(url: string, onMessage: (message: Message) => Promise<void>, signal: AbortSignal): Promise<boolean> {
    return new Promise((resolve) => {
      const ws = this.socket(url);
      let ready = false;
      const stop = () => ws.close();
      signal.addEventListener("abort", stop);
      ws.addEventListener("close", () => {
        signal.removeEventListener("abort", stop);
        resolve(ready);
      });
      ws.addEventListener("message", (event) => {
        let envelope: Envelope;
        try {
          envelope = JSON.parse(String(event.data)) as Envelope;
        } catch {
          return;
        }
        if (envelope.type === "hello") ready = true;
        // Slack rotates sockets every few hours and says so first.
        if (envelope.type === "disconnect") ws.close();
        // Acknowledge at once: Slack resends anything not acked within three seconds.
        if (envelope.envelope_id) ws.send(JSON.stringify({ envelope_id: envelope.envelope_id }));
        if (envelope.type === "events_api" && envelope.payload?.event) this.deliver(envelope.payload.event, onMessage);
      });
    });
  }

  private deliver(event: SlackEvent, onMessage: (message: Message) => Promise<void>): void {
    // Plain direct messages only: no edits, joins or bot posts, including ox's own.
    if (event.type !== "message" || event.channel_type !== "im" || event.subtype || event.bot_id) return;
    if (event.user !== this.ownerId) {
      console.warn(`slack: ignored a message from ${event.user ?? "unknown"}`);
      return;
    }
    const text = (event.text ?? "").trim();
    if (!text || this.seen.includes(event.ts)) return;
    this.seen.push(event.ts);
    if (this.seen.length > 200) this.seen.shift();
    this.latest.set(event.channel, event.ts);

    // A message inside a thread replies to the thread's first message, which
    // is the task that started it: that is how a task is continued in Slack.
    const replyTo = event.thread_ts && event.thread_ts !== event.ts ? event.thread_ts : undefined;
    if (replyTo) this.threadOf.set(event.ts, replyTo);
    void onMessage({
      channel: this.name,
      chat: event.channel,
      id: event.ts,
      text,
      ...(replyTo === undefined ? {} : { replyTo }),
    }).catch((error: unknown) => console.error(`slack: ${error instanceof Error ? error.message : String(error)}`));
  }

  async send(chat: string, text: string, replyTo?: string): Promise<string> {
    // Slack threads hang off their first message, never off a reply.
    const thread = replyTo === undefined ? undefined : (this.threadOf.get(replyTo) ?? replyTo);
    let last = "";
    for (const piece of split(text, MAX_TEXT)) {
      const sent = await this.call<{ ts: string }>("chat.postMessage", {
        channel: chat,
        text: piece,
        // Plain text: the model's words should not be able to @channel anyone.
        parse: "none",
        link_names: false,
        unfurl_links: false,
        ...(thread === undefined ? {} : { thread_ts: thread }),
      });
      last = sent.ts;
      if (thread !== undefined) this.threadOf.set(sent.ts, thread);
    }
    return last;
  }

  async edit(chat: string, id: string, text: string): Promise<void> {
    await this.call("chat.update", { channel: chat, ts: id, text: text.slice(0, MAX_TEXT), parse: "none", link_names: false });
  }

  /** Slack has no typing indicator for bots, so ox puts 👀 on the message it is working on. */
  async busy(chat: string): Promise<void> {
    const ts = this.latest.get(chat);
    if (!ts) return;
    try {
      await this.call("reactions.add", { channel: chat, timestamp: ts, name: "eyes" });
    } catch {
      // Cosmetic, and already_reacted is common: never fail a task over it.
    }
  }
}
