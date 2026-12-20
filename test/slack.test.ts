import { expect, test, vi } from "vitest";
import type { Message } from "../src/channels/channel.js";
import type { SocketLike } from "../src/channels/discord.js";
import { SlackChannel } from "../src/channels/slack.js";
import { loadConfig } from "../src/config.js";

const OWNER = "U0OWNER01";

function fakeSocket() {
  const sent: unknown[] = [];
  const listeners: { message: ((event: { data: unknown }) => void)[]; close: (() => void)[] } = { message: [], close: [] };
  const socket: SocketLike = {
    send: (data) => void sent.push(JSON.parse(data)),
    close: () => listeners.close.forEach((listener) => listener()),
    addEventListener: ((type: "message" | "close", listener: never) => listeners[type].push(listener)) as SocketLike["addEventListener"],
  };
  const speak = (frame: object) => listeners.message.forEach((listener) => listener({ data: JSON.stringify(frame) }));
  return { socket, sent, speak };
}

const event = (n: number, user: string, text: string, extra: object = {}) => ({
  type: "events_api",
  envelope_id: `env-${n}`,
  payload: { event: { type: "message", channel_type: "im", channel: "D1", user, text, ts: `1700000000.00000${n}`, ...extra } },
});

test("acknowledges every envelope and delivers only the owner's plain DMs, once", async () => {
  const wire = fakeSocket();
  const got: Message[] = [];
  const channel = new SlackChannel("xoxb-1", "xapp-1", OWNER, fetch, () => wire.socket);
  const stop = new AbortController();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const done = channel.session("wss://x", async (message) => void got.push(message), stop.signal);

  wire.speak({ type: "hello" });
  wire.speak(event(1, OWNER, "dply: fix the typo"));
  wire.speak(event(1, OWNER, "dply: fix the typo")); // Slack resending the same message
  wire.speak(event(2, "U0STRANGER", "do my bidding"));
  wire.speak(event(3, OWNER, "edited", { subtype: "message_changed" }));
  wire.speak(event(4, OWNER, "ox's own reply", { bot_id: "B1" }));
  wire.speak(event(5, OWNER, "in a channel", { channel_type: "channel" }));
  await Promise.resolve();

  expect(got).toEqual([{ channel: "slack", chat: "D1", id: "1700000000.000001", text: "dply: fix the typo" }]);
  expect(wire.sent).toEqual([1, 1, 2, 3, 4, 5].map((n) => ({ envelope_id: `env-${n}` })));

  // A message in a thread continues the task that started the thread.
  wire.speak(event(6, OWNER, "also the tests", { thread_ts: "1700000000.000001" }));
  await Promise.resolve();
  expect(got.at(-1)?.replyTo).toBe("1700000000.000001");

  stop.abort();
  await expect(done).resolves.toBe(true);
});

test("closes when Slack says it is about to disconnect", async () => {
  const wire = fakeSocket();
  const channel = new SlackChannel("xoxb-1", "xapp-1", OWNER, fetch, () => wire.socket);
  const done = channel.session("wss://x", async () => {}, new AbortController().signal);
  wire.speak({ type: "disconnect", reason: "refresh_requested" });
  await expect(done).resolves.toBe(false);
});

test("replies in the thread, never pings anyone, and keeps follow-ups in the same thread", async () => {
  const bodies: Record<string, unknown>[] = [];
  let n = 0;
  const fake = (async (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)) as Record<string, unknown>);
    return new Response(JSON.stringify({ ok: true, ts: `9.${++n}` }));
  }) as typeof fetch;
  const channel = new SlackChannel("xoxb-1", "xapp-1", OWNER, fake);

  const first = await channel.send("D1", "On it.", "1.0");
  await channel.send("D1", "Opened a pull request.", first);
  expect(bodies[0]).toMatchObject({ channel: "D1", thread_ts: "1.0", parse: "none", link_names: false });
  // Replying to ox's own message in the thread still threads under the original.
  expect(bodies[1]).toMatchObject({ thread_ts: "1.0" });
});

test("surfaces Slack's ok: false as an error", async () => {
  const fake = (async () => new Response(JSON.stringify({ ok: false, error: "invalid_auth" }))) as unknown as typeof fetch;
  await expect(new SlackChannel("xoxb-1", "xapp-1", OWNER, fake).connect()).rejects.toThrow("invalid_auth");
});

test("Slack settings are all or nothing, and checked", () => {
  const base = { GITHUB_TOKEN: "ghp_x", OX_REPOS: "ishyverma/dply" } as NodeJS.ProcessEnv;
  expect(loadConfig({ ...base, SLACK_BOT_TOKEN: "xoxb-1", SLACK_APP_TOKEN: "xapp-1", SLACK_OWNER_ID: OWNER }).slack).toEqual({
    botToken: "xoxb-1",
    appToken: "xapp-1",
    ownerId: OWNER,
  });
  expect(() => loadConfig({ ...base, SLACK_BOT_TOKEN: "xoxb-1", SLACK_APP_TOKEN: "xapp-1" })).toThrow("would answer anyone");
  expect(() => loadConfig({ ...base, SLACK_BOT_TOKEN: "xoxb-1", SLACK_OWNER_ID: OWNER })).toThrow("app-level token");
  expect(() => loadConfig({ ...base, SLACK_BOT_TOKEN: "xoxp-1", SLACK_APP_TOKEN: "xapp-1", SLACK_OWNER_ID: OWNER })).toThrow("bot token");
  expect(() => loadConfig({ ...base, SLACK_BOT_TOKEN: "xoxb-1", SLACK_APP_TOKEN: "xapp-1", SLACK_OWNER_ID: "shyam" })).toThrow("member ID");
});
