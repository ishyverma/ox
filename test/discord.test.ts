import { afterEach, expect, test, vi } from "vitest";
import { DIRECT_MESSAGES, DiscordChannel, type SocketLike } from "../src/channels/discord.js";
import type { Message } from "../src/channels/channel.js";
import { loadConfig } from "../src/config.js";

const OWNER = "123456789012345678";

/** A gateway that records what ox sends and lets the test speak for Discord. */
function fakeGateway() {
  const sent: { op: number; d: unknown }[] = [];
  const listeners: { message: ((event: { data: unknown }) => void)[]; close: (() => void)[] } = { message: [], close: [] };
  const socket: SocketLike = {
    send: (data) => void sent.push(JSON.parse(data) as { op: number; d: unknown }),
    close: () => listeners.close.forEach((listener) => listener()),
    addEventListener: ((type: "message" | "close", listener: never) => listeners[type].push(listener)) as SocketLike["addEventListener"],
  };
  const speak = (frame: object) => listeners.message.forEach((listener) => listener({ data: JSON.stringify(frame) }));
  return { socket, sent, speak };
}

afterEach(() => vi.useRealTimers());

const dm = (author: string, content: string, extra: object = {}) => ({
  op: 0,
  t: "MESSAGE_CREATE",
  s: 2,
  d: { id: "m1", channel_id: "c1", content, author: { id: author }, ...extra },
});

test("says hello properly: heartbeat, then identify with direct messages only", async () => {
  vi.useFakeTimers();
  const gateway = fakeGateway();
  const channel = new DiscordChannel("tok", OWNER, fetch, () => gateway.socket);
  const stop = new AbortController();
  const done = channel.session(async () => {}, stop.signal);

  gateway.speak({ op: 10, d: { heartbeat_interval: 1000 } });
  expect(gateway.sent[0]).toMatchObject({ op: 2, d: { token: "tok", intents: DIRECT_MESSAGES } });
  // Only the DM intent: no server messages, no privileged content intent.
  expect((gateway.sent[0]?.d as { intents: number }).intents).toBe(1 << 12);

  gateway.speak({ op: 0, t: "READY", s: 1, d: {} });
  vi.advanceTimersByTime(1000);
  expect(gateway.sent.at(-1)).toEqual({ op: 1, d: 1 }); // heartbeats carry the last sequence

  stop.abort();
  await expect(done).resolves.toBe(true);
});

test("delivers the owner's direct messages and nobody else's", async () => {
  const gateway = fakeGateway();
  const got: Message[] = [];
  const channel = new DiscordChannel("tok", OWNER, fetch, () => gateway.socket);
  const stop = new AbortController();
  const done = channel.session(async (message) => void got.push(message), stop.signal);
  vi.spyOn(console, "warn").mockImplementation(() => {});

  gateway.speak(dm(OWNER, "dply: fix the typo"));
  gateway.speak(dm("999999999999999999", "do my bidding"));
  gateway.speak(dm(OWNER, "in a server", { guild_id: "g1" }));
  gateway.speak(dm("888888888888888888", "the bot's own reply", { author: { id: "888888888888888888", bot: true } }));
  await Promise.resolve();

  expect(got).toEqual([{ channel: "discord", chat: "c1", id: "m1", text: "dply: fix the typo" }]);

  // A reply carries the message it replies to, so the task can be continued.
  gateway.speak(dm(OWNER, "also the tests", { message_reference: { message_id: "1234567890123456789" } }));
  await Promise.resolve();
  expect(got.at(-1)?.replyTo).toBe("1234567890123456789");
  stop.abort();
  await done;
});

test("starts over when Discord asks it to", async () => {
  const gateway = fakeGateway();
  const channel = new DiscordChannel("tok", OWNER, fetch, () => gateway.socket);
  const done = channel.session(async () => {}, new AbortController().signal);
  gateway.speak({ op: 7 });
  // Closed without reaching READY, so the caller backs off before retrying.
  await expect(done).resolves.toBe(false);
});

test("replies under the message, split to Discord's limit, pinging no one", async () => {
  const bodies: Record<string, unknown>[] = [];
  let next = 0;
  const fetchImpl = vi.fn(async (_url: string | URL, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
    return Response.json({ id: `r${++next}` });
  }) as unknown as typeof fetch;
  const channel = new DiscordChannel("tok", OWNER, fetchImpl, () => fakeGateway().socket);

  const last = await channel.send("c1", `${"a".repeat(1500)}\n${"b".repeat(1500)}`, "m1");
  expect(last).toBe("r2");
  expect(bodies).toHaveLength(2);
  expect(bodies.every((body) => String(body.content).length <= 2000)).toBe(true);
  // Only the first piece threads under the owner's message.
  expect(bodies[0]?.message_reference).toEqual({ message_id: "m1", fail_if_not_exists: false });
  expect(bodies[1]?.message_reference).toBeUndefined();
  expect(bodies[0]?.allowed_mentions).toEqual({ parse: [] });
});

test("Discord settings are all or nothing, like Telegram's", () => {
  const base = { GITHUB_TOKEN: "x", OX_REPOS: "me/app" } as NodeJS.ProcessEnv;
  expect(loadConfig(base).discord).toBeUndefined();
  expect(loadConfig({ ...base, DISCORD_BOT_TOKEN: "t", DISCORD_OWNER_ID: OWNER }).discord).toEqual({ token: "t", ownerId: OWNER });
  expect(() => loadConfig({ ...base, DISCORD_BOT_TOKEN: "t" })).toThrow("would answer anyone");
  expect(() => loadConfig({ ...base, DISCORD_BOT_TOKEN: "t", DISCORD_OWNER_ID: "shyam" })).toThrow("isn't a Discord user ID");
});
