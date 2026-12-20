/**
 * Discord as a channel: the gateway for messages in, REST for replies out.
 *
 * Written against Discord's API directly, using Node's built-in WebSocket, so
 * this costs no dependency — the same reason Telegram has none.
 *
 * Direct messages only. ox asks for the DIRECT_MESSAGES intent and nothing
 * else: no server messages, and no privileged message-content intent, because
 * Discord exempts DMs from it. The least the bot can see is the most it should.
 */
import { pause, split, type Channel, type Message } from "./channel.js";

const API = "https://discord.com/api/v10";
const GATEWAY = "wss://gateway.discord.gg/?v=10&encoding=json";
/** Discord refuses longer messages. */
export const MAX_TEXT = 2000;
/** Gateway intent bit for direct messages. */
export const DIRECT_MESSAGES = 1 << 12;

/** What ox needs from a WebSocket: the built-in one, or a fake in tests. */
export interface SocketLike {
  send(data: string): void;
  close(): void;
  addEventListener(type: "message", listener: (event: { data: unknown }) => void): void;
  addEventListener(type: "close", listener: () => void): void;
}

interface Frame {
  op: number;
  d?: unknown;
  s?: number | null;
  t?: string | null;
}

interface DiscordMessage {
  id: string;
  channel_id: string;
  guild_id?: string;
  content: string;
  author?: { id: string; bot?: boolean };
  message_reference?: { message_id?: string };
}

export class DiscordChannel implements Channel {
  readonly name = "discord";

  constructor(
    private readonly token: string,
    private readonly ownerId: string,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly socket: (url: string) => SocketLike = (url) => new WebSocket(url) as unknown as SocketLike,
  ) {}

  private async rest<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await this.fetchImpl(`${API}${path}`, {
      ...init,
      headers: {
        authorization: `Bot ${this.token}`,
        "user-agent": "DiscordBot (https://github.com/ishyverma/ox, 0.1)",
        ...(init.body ? { "content-type": "application/json" } : {}),
      },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      // The token is in a header, never the message, so this is safe to show.
      throw new Error(`Discord ${response.status} on ${path}: ${(await response.text()).slice(0, 200)}`);
    }
    return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
  }

  async connect(): Promise<string> {
    const me = await this.rest<{ username: string }>("/users/@me");
    return me.username;
  }

  async listen(onMessage: (message: Message) => Promise<void>, signal: AbortSignal): Promise<void> {
    let wait = 1000;
    while (!signal.aborted) {
      const ready = await this.session(onMessage, signal);
      if (signal.aborted) return;
      // A session that got as far as READY was healthy: start the backoff over.
      wait = ready ? 1000 : Math.min(wait * 2, 60_000);
      console.warn(`discord: gateway closed, reconnecting in ${Math.round(wait / 1000)}s`);
      await pause(wait, signal);
    }
  }

  /**
   * One gateway connection, until it closes. Resolves true if it got as far as
   * READY. Resuming a dropped session is deliberately not implemented: a fresh
   * identify is simpler, and a DM missed during a reconnect is a message the
   * owner can send again.
   */
  session(onMessage: (message: Message) => Promise<void>, signal: AbortSignal): Promise<boolean> {
    return new Promise((resolve) => {
      const ws = this.socket(GATEWAY);
      let sequence: number | null = null;
      let heartbeat: ReturnType<typeof setInterval> | undefined;
      let ready = false;
      const send = (op: number, d: unknown) => ws.send(JSON.stringify({ op, d }));
      const stop = () => ws.close();
      signal.addEventListener("abort", stop);

      ws.addEventListener("close", () => {
        if (heartbeat) clearInterval(heartbeat);
        signal.removeEventListener("abort", stop);
        resolve(ready);
      });

      ws.addEventListener("message", (event) => {
        let frame: Frame;
        try {
          frame = JSON.parse(String(event.data)) as Frame;
        } catch {
          return;
        }
        if (typeof frame.s === "number") sequence = frame.s;

        switch (frame.op) {
          case 10: {
            // Hello: start the heartbeat Discord asks for, then say who we are.
            const every = (frame.d as { heartbeat_interval: number }).heartbeat_interval;
            heartbeat = setInterval(() => send(1, sequence), every);
            heartbeat.unref?.();
            send(2, {
              token: this.token,
              intents: DIRECT_MESSAGES,
              properties: { os: process.platform, browser: "ox", device: "ox" },
            });
            return;
          }
          case 1:
            send(1, sequence); // Discord wants a heartbeat now.
            return;
          case 7:
          case 9:
            ws.close(); // Reconnect, or invalid session: start over.
            return;
          case 0:
            if (frame.t === "READY") ready = true;
            if (frame.t === "MESSAGE_CREATE") this.deliver(frame.d as DiscordMessage, onMessage);
            return;
          default:
            return;
        }
      });
    });
  }

  private deliver(message: DiscordMessage, onMessage: (message: Message) => Promise<void>): void {
    // DMs only, from the owner only. Anything else — a server channel, another
    // user, the bot's own replies — is dropped without a word.
    if (message.guild_id !== undefined) return;
    if (message.author?.id !== this.ownerId) {
      if (!message.author?.bot) console.warn(`discord: ignored a message from ${message.author?.id ?? "unknown"}`);
      return;
    }
    if (!message.content.trim()) return;
    const replyTo = message.message_reference?.message_id;
    void onMessage({
      channel: this.name,
      chat: message.channel_id,
      id: message.id,
      text: message.content,
      ...(replyTo === undefined ? {} : { replyTo }),
    }).catch((error: unknown) =>
      console.error(`discord: ${error instanceof Error ? error.message : String(error)}`),
    );
  }

  async send(chat: string, text: string, replyTo?: string): Promise<string> {
    let last = "";
    for (const [index, piece] of split(text, MAX_TEXT).entries()) {
      const sent = await this.rest<{ id: string }>(`/channels/${chat}/messages`, {
        method: "POST",
        body: JSON.stringify({
          content: piece,
          // Never ping anyone: the model's text should not be able to @everyone.
          allowed_mentions: { parse: [] },
          ...(index === 0 && replyTo ? { message_reference: { message_id: replyTo, fail_if_not_exists: false } } : {}),
        }),
      });
      last = sent.id;
    }
    return last;
  }

  async edit(chat: string, id: string, text: string): Promise<void> {
    await this.rest(`/channels/${chat}/messages/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ content: text.slice(0, MAX_TEXT), allowed_mentions: { parse: [] } }),
    });
  }

  async busy(chat: string): Promise<void> {
    try {
      await this.rest(`/channels/${chat}/typing`, { method: "POST" });
    } catch {
      // Cosmetic only: never fail a task because the typing hint didn't send.
    }
  }
}
