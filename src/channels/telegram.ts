import { readFile } from "node:fs/promises";
/** Telegram as a channel: long polling in, sendMessage out, one owner. */
import { Telegram } from "../telegram.js";
import { pause, type Channel, type Message } from "./channel.js";

export class TelegramChannel implements Channel {
  readonly name = "telegram";
  private readonly api: Telegram;

  constructor(
    token: string,
    private readonly ownerId: number,
    fetchImpl: typeof fetch = fetch,
  ) {
    this.api = new Telegram(token, fetchImpl);
  }

  async connect(): Promise<string> {
    const name = `@${await this.api.whoAmI()}`;
    // The ox face on a bot that has none. Cosmetic: never stop ox over it.
    await readFile(new URL("../../site/brand/ox-avatar.png", import.meta.url))
      .then((png) => this.api.ensurePhoto(png))
      .then((done) => {
        if (done === "set") console.log(`  gave ${name} the ox picture`);
      })
      .catch(() => {});
    return name;
  }

  async listen(onMessage: (message: Message) => Promise<void>, signal: AbortSignal): Promise<void> {
    while (!signal.aborted) {
      let incoming;
      try {
        incoming = await this.api.receive(30, signal);
      } catch (error) {
        if (signal.aborted) return;
        console.error(`telegram: ${error instanceof Error ? error.message : String(error)}`);
        await pause(5000, signal);
        continue;
      }
      for (const message of incoming) {
        // One owner. Anyone else is ignored without a reply, so the bot gives
        // nothing away to a stranger who finds it.
        if (message.fromId !== this.ownerId) {
          console.warn(`telegram: ignored a message from ${message.fromId}`);
          continue;
        }
        await onMessage({
          channel: this.name,
          chat: String(message.chatId),
          id: String(message.messageId),
          text: message.text,
          ...(message.replyToMessageId === undefined ? {} : { replyTo: String(message.replyToMessageId) }),
        });
      }
    }
  }

  async edit(chat: string, id: string, text: string): Promise<void> {
    await this.api.edit(Number(chat), Number(id), text);
  }

  async send(chat: string, text: string, replyTo?: string): Promise<string> {
    return String(await this.api.send(Number(chat), text, replyTo === undefined ? undefined : Number(replyTo)));
  }

  busy(chat: string): Promise<void> {
    return this.api.busy(Number(chat));
  }
}
