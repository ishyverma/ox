/**
 * The smallest Telegram client ox needs: long-poll for messages, send
 * replies. Written against the Bot API directly so the project keeps one
 * dependency, which matters for something that holds a token to your repos.
 */
import { split as splitText } from "./channels/channel.js";

export interface Incoming {
  updateId: number;
  chatId: number;
  fromId: number;
  messageId: number;
  text: string;
  /** Set when the message is a reply, which is how ox follows a task. */
  replyToMessageId?: number;
}

interface ApiResult<T> {
  ok: boolean;
  result?: T;
  description?: string;
}

/** Telegram refuses anything longer, so long output is sent in pieces. */
export const MAX_TEXT = 4096;

export class TelegramError extends Error {}

export class Telegram {
  private offset = 0;

  constructor(
    private readonly token: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private async call<T>(method: string, body: unknown, signal?: AbortSignal): Promise<T> {
    const response = await this.fetchImpl(`https://api.telegram.org/bot${this.token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    });
    const payload = (await response.json()) as ApiResult<T>;
    if (!payload.ok || payload.result === undefined) {
      // The token is in the URL, never in the message, so this is safe to show.
      throw new TelegramError(`Telegram refused ${method}: ${payload.description ?? response.status}`);
    }
    return payload.result;
  }

  /**
   * Gives the bot the ox picture, once: only when it has no photo yet, so a
   * picture the owner chose in @BotFather is never replaced.
   */
  async ensurePhoto(png: Uint8Array): Promise<"set" | "kept"> {
    const me = await this.call<{ id: number }>("getMe", {});
    const photos = await this.call<{ total_count: number }>("getUserProfilePhotos", { user_id: me.id, limit: 1 });
    if (photos.total_count > 0) return "kept";
    const form = new FormData();
    form.append("photo", JSON.stringify({ type: "static", photo: "attach://avatar" }));
    form.append("avatar", new Blob([Uint8Array.from(png)], { type: "image/png" }), "ox.png");
    const response = await this.fetchImpl(`https://api.telegram.org/bot${this.token}/setMyProfilePhoto`, { method: "POST", body: form });
    const payload = (await response.json()) as ApiResult<boolean>;
    if (!payload.ok) throw new TelegramError(`Telegram refused setMyProfilePhoto: ${payload.description ?? response.status}`);
    return "set";
  }

  /** Confirms the token works, and returns the bot's @name. */
  async whoAmI(): Promise<string> {
    const me = await this.call<{ username?: string }>("getMe", {});
    return me.username ?? "unknown";
  }

  /**
   * Waits up to `seconds` for messages. Telegram holds the request open until
   * something arrives, so this is a long poll rather than a busy loop.
   */
  async receive(seconds = 30, signal?: AbortSignal): Promise<Incoming[]> {
    const updates = await this.call<RawUpdate[]>(
      "getUpdates",
      { offset: this.offset, timeout: seconds, allowed_updates: ["message"] },
      signal,
    );
    const found: Incoming[] = [];
    for (const update of updates) {
      // Acknowledge every update, including ones ox ignores, or Telegram resends it.
      this.offset = Math.max(this.offset, update.update_id + 1);
      const message = update.message;
      if (!message?.text || message.from === undefined) continue;
      found.push({
        updateId: update.update_id,
        chatId: message.chat.id,
        fromId: message.from.id,
        messageId: message.message_id,
        text: message.text,
        ...(message.reply_to_message ? { replyToMessageId: message.reply_to_message.message_id } : {}),
      });
    }
    return found;
  }

  /** Sends text, split if Telegram would refuse its length. Returns the last message's id. */
  async send(chatId: number, text: string, replyTo?: number): Promise<number> {
    let last = 0;
    for (const piece of splitText(text, MAX_TEXT)) {
      const sent = await this.call<{ message_id: number }>("sendMessage", {
        chat_id: chatId,
        text: piece,
        link_preview_options: { is_disabled: true },
        ...(replyTo === undefined ? {} : { reply_to_message_id: replyTo }),
      });
      last = sent.message_id;
    }
    return last;
  }

  /** Replaces a message's text. "Not modified" is not an error: the text was already right. */
  async edit(chatId: number, messageId: number, text: string): Promise<void> {
    try {
      await this.call("editMessageText", {
        chat_id: chatId,
        message_id: messageId,
        text: text.slice(0, MAX_TEXT),
        link_preview_options: { is_disabled: true },
      });
    } catch (error) {
      if (!String(error instanceof Error ? error.message : error).includes("not modified")) throw error;
    }
  }

  /** Shows "typing…" so a long task doesn't look like a dead bot. */
  async busy(chatId: number): Promise<void> {
    try {
      await this.call("sendChatAction", { chat_id: chatId, action: "typing" });
    } catch {
      // Cosmetic only: never fail a task because the typing hint didn't send.
    }
  }
}

interface RawUpdate {
  update_id: number;
  message?: {
    message_id: number;
    text?: string;
    from?: { id: number };
    chat: { id: number };
    reply_to_message?: { message_id: number };
  };
}

