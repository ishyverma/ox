/**
 * WhatsApp as a channel, through Meta's WhatsApp Cloud API.
 *
 * WhatsApp has no socket a bot can open: Meta delivers messages to a public
 * webhook. So this channel runs its own small HTTP listener, on its own port,
 * apart from the dashboard. Point a tunnel (cloudflared, ngrok) at that port
 * and only the webhook is reachable from outside; the dashboard stays on
 * loopback.
 *
 * Every delivery is checked against the app secret (X-Hub-Signature-256)
 * before it is read, and only the owner's number is answered.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import { split, type Channel, type Message } from "./channel.js";

/** The Graph API version ox was written against. */
export const GRAPH = "https://graph.facebook.com/v23.0";
/** WhatsApp refuses text messages longer than this. */
export const MAX_TEXT = 4096;
/** Where Meta is told to deliver: https://<your tunnel>/whatsapp */
export const WEBHOOK_PATH = "/whatsapp";

export interface WhatsAppOptions {
  /** A system-user access token with whatsapp_business_messaging. */
  token: string;
  /** The phone number ID, from the app's WhatsApp → API Setup page. */
  phoneId: string;
  /** The app secret, which signs every webhook delivery. */
  appSecret: string;
  /** Any string you choose, typed into Meta's webhook form too. */
  verifyToken: string;
  /** The owner's number, digits only with the country code: 919876543210. */
  owner: string;
  /** Where the webhook listens, on loopback. */
  port: number;
}

interface Webhook {
  entry?: {
    changes?: {
      value?: {
        messages?: { from: string; id: string; type: string; text?: { body: string }; context?: { id?: string } }[];
      };
    }[];
  }[];
}

export class WhatsAppChannel implements Channel {
  readonly name = "whatsapp";
  /** Meta redelivers anything it isn't sure arrived. Seen ids, newest last. */
  private readonly seen: string[] = [];
  /** The owner's latest message, for the typing indicator. */
  private latest: string | undefined;

  constructor(
    private readonly options: WhatsAppOptions,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private async graph<T>(path: string, body?: unknown): Promise<T> {
    const response = await this.fetchImpl(`${GRAPH}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        authorization: `Bearer ${this.options.token}`,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      // The token is in a header, never in the message, so this is safe to show.
      throw new Error(`WhatsApp ${response.status} on ${path}: ${(await response.text()).slice(0, 200)}`);
    }
    return (await response.json()) as T;
  }

  async connect(): Promise<string> {
    const phone = await this.graph<{ display_phone_number?: string }>(`/${this.options.phoneId}?fields=display_phone_number`);
    return phone.display_phone_number ?? this.options.phoneId;
  }

  /** True when the body was signed with the app secret. Constant-time. */
  verify(raw: string, signature: string | undefined): boolean {
    if (!signature?.startsWith("sha256=")) return false;
    const expected = createHmac("sha256", this.options.appSecret).update(raw).digest();
    const given = Buffer.from(signature.slice("sha256=".length), "hex");
    return given.length === expected.length && timingSafeEqual(given, expected);
  }

  /**
   * Reads one signed delivery: the owner's new text messages, in order. Null
   * means the signature was wrong and nothing in the body may be trusted.
   */
  receive(raw: string, signature: string | undefined): Message[] | null {
    if (!this.verify(raw, signature)) return null;
    let body: Webhook;
    try {
      body = JSON.parse(raw) as Webhook;
    } catch {
      return [];
    }
    const messages: Message[] = [];
    for (const entry of body.entry ?? []) {
      for (const change of entry.changes ?? []) {
        for (const message of change.value?.messages ?? []) {
          if (message.from !== this.options.owner) {
            console.warn(`whatsapp: ignored a message from ${message.from}`);
            continue;
          }
          const text = message.type === "text" ? (message.text?.body ?? "").trim() : "";
          if (!text || this.seen.includes(message.id)) continue;
          this.seen.push(message.id);
          if (this.seen.length > 200) this.seen.shift();
          this.latest = message.id;
          const replyTo = message.context?.id;
          messages.push({
            channel: this.name,
            chat: message.from,
            id: message.id,
            text,
            ...(replyTo === undefined ? {} : { replyTo }),
          });
        }
      }
    }
    return messages;
  }

  listen(onMessage: (message: Message) => Promise<void>, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      const server = createServer((request, response) => {
        const url = new URL(request.url ?? "/", "http://localhost");
        if (url.pathname !== WEBHOOK_PATH) {
          response.writeHead(404).end();
          return;
        }
        // Meta's one-time handshake when the webhook is saved.
        if (request.method === "GET") {
          const ok = url.searchParams.get("hub.mode") === "subscribe" && url.searchParams.get("hub.verify_token") === this.options.verifyToken;
          response.writeHead(ok ? 200 : 403, { "content-type": "text/plain" }).end(ok ? (url.searchParams.get("hub.challenge") ?? "") : "");
          return;
        }
        if (request.method !== "POST") {
          response.writeHead(405).end();
          return;
        }
        void readBody(request)
          .then((raw) => {
            const messages = this.receive(raw, header(request, "x-hub-signature-256"));
            if (messages === null) {
              console.warn("whatsapp: refused a delivery with a bad signature");
              response.writeHead(401).end();
              return;
            }
            // Answer first: Meta retries a webhook that takes too long.
            response.writeHead(200).end();
            for (const message of messages) {
              void onMessage(message).catch((error: unknown) =>
                console.error(`whatsapp: ${error instanceof Error ? error.message : String(error)}`),
              );
            }
          })
          .catch(() => response.writeHead(400).end());
      });
      server.on("error", reject);
      // Loopback only: the tunnel reaches it, the network doesn't.
      server.listen(this.options.port, "127.0.0.1");
      signal.addEventListener("abort", () => server.close(() => resolve()));
    });
  }

  async send(chat: string, text: string, replyTo?: string): Promise<string> {
    let last = "";
    for (const [index, piece] of split(text, MAX_TEXT).entries()) {
      const sent = await this.graph<{ messages?: { id: string }[] }>(`/${this.options.phoneId}/messages`, {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: chat,
        type: "text",
        text: { body: piece, preview_url: false },
        ...(index === 0 && replyTo ? { context: { message_id: replyTo } } : {}),
      });
      last = sent.messages?.[0]?.id ?? last;
    }
    return last;
  }

  /** Marks the owner's message read and shows "typing…", which WhatsApp clears on the next reply. */
  async busy(): Promise<void> {
    if (!this.latest) return;
    try {
      await this.graph(`/${this.options.phoneId}/messages`, {
        messaging_product: "whatsapp",
        status: "read",
        message_id: this.latest,
        typing_indicator: { type: "text" },
      });
    } catch {
      // Cosmetic only: never fail a task because the typing hint didn't send.
    }
  }
}

function header(request: IncomingMessage, name: string): string | undefined {
  const value = request.headers[name];
  return Array.isArray(value) ? value[0] : value;
}

/** The raw body, as signed: parsing first would break the signature check. Capped at 1 MB. */
function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > 1_000_000) {
        reject(new Error("too large"));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}
