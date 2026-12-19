/**
 * The smallest Telegram client errand needs: long-poll for messages, send
 * replies. Written against the Bot API directly so the project keeps one
 * dependency, which matters for something that holds a token to your repos.
 */

export interface Incoming {
  updateId: number;
  chatId: number;
  fromId: number;
  messageId: number;
  text: string;
  /** Set when the message is a reply, which is how errand follows a task. */
  replyToMessageId?: number;
}

interface ApiResult<T> {
  ok: boolean;
  result?: T;
  description?: string;
}

/** Telegram refuses anything longer, so long output is sent in pieces. */
const MAX_TEXT = 4096;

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
      // Acknowledge every update, including ones errand ignores, or Telegram resends it.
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
    for (const piece of split(text)) {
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

/** Splits on line breaks where it can, so code and lists survive the cut. */
export function split(text: string, limit = MAX_TEXT): string[] {
  if (text.length <= limit) return [text];
  const pieces: string[] = [];
  let rest = text;
  while (rest.length > limit) {
    const window = rest.slice(0, limit);
    const breakAt = window.lastIndexOf("\n");
    const cut = breakAt > limit * 0.5 ? breakAt + 1 : limit;
    pieces.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  if (rest.length > 0) pieces.push(rest);
  return pieces;
}
