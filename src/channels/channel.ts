/**
 * A place the owner can talk to ox from: Telegram, Discord, Slack, WhatsApp.
 * The daemon treats them identically, which is the point of this file.
 *
 * Owner filtering happens inside each channel, because "who is the owner" is
 * answered in each platform's own ids. A channel never delivers a message from
 * anyone else, so nothing downstream has to remember to check.
 */

export interface Message {
  /** Which channel it came from, for logs and for replies. */
  channel: string;
  /** Where to reply: a chat, a DM channel. Opaque outside the channel. */
  chat: string;
  /** The message itself, for threading replies under it. */
  id: string;
  text: string;
  /** The message this one replies to, when it is a reply: how a task is continued. */
  replyTo?: string;
  /** Set when the message is a comment on a pull request: ox works on that pull request's branch. */
  pullRequest?: { number: number; url: string; branch: string };
}

export interface Channel {
  readonly name: string;
  /**
   * True where every reply belongs in the task's thread (Slack). Elsewhere only
   * the first reply quotes the task, so a chat doesn't fill with quotes.
   */
  readonly threaded?: boolean;
  /** Checks the credentials and says who the bot is, before anything is listened to. */
  connect(): Promise<string>;
  /** Delivers the owner's messages until the signal aborts. Messages from anyone else are dropped. */
  listen(onMessage: (message: Message) => Promise<void>, signal: AbortSignal): Promise<void>;
  /** Sends text, split to the platform's limit. Returns the id of the last piece sent. */
  send(chat: string, text: string, replyTo?: string): Promise<string>;
  /** Shows that ox is working, so a long task doesn't look like a dead bot. Never throws. */
  busy(chat: string): Promise<void>;
  /**
   * Replaces the text of a message ox sent, where the platform allows it: one
   * status message that updates as ox works, instead of a message per step.
   */
  edit?(chat: string, id: string, text: string): Promise<void>;
  /** True where markdown renders (GitHub). Everywhere else ox sends plain text. */
  readonly markdown?: boolean;
}

/** Splits on line breaks where it can, so code and lists survive the cut. */
export function split(text: string, limit: number): string[] {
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

export const pause = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((done) => {
    const timer = setTimeout(done, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      done();
    });
  });
