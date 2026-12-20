import { createHmac } from "node:crypto";
import { expect, test, vi } from "vitest";
import { WhatsAppChannel, type WhatsAppOptions } from "../src/channels/whatsapp.js";
import { loadConfig } from "../src/config.js";

const options: WhatsAppOptions = { token: "EAA", phoneId: "1055", appSecret: "shh", verifyToken: "v", owner: "919876543210", port: 4399 };
const sign = (raw: string, secret = options.appSecret) => `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`;

const delivery = (...messages: object[]) => JSON.stringify({ entry: [{ changes: [{ value: { messages } }] }] });
const text = (id: string, from: string, body: string, extra: object = {}) => ({ id, from, type: "text", text: { body }, ...extra });

test("trusts nothing that isn't signed with the app secret", () => {
  const channel = new WhatsAppChannel(options);
  const raw = delivery(text("wamid.1", options.owner, "fix it"));
  expect(channel.receive(raw, undefined)).toBeNull();
  expect(channel.receive(raw, sign(raw, "wrong"))).toBeNull();
  expect(channel.receive(raw, "sha256=abc")).toBeNull();
  expect(channel.receive(raw, sign(raw))).toHaveLength(1);
});

test("delivers the owner's text messages once, with replies threaded", () => {
  const channel = new WhatsAppChannel(options);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const raw = delivery(
    text("wamid.1", options.owner, "dply: fix the typo"),
    text("wamid.2", "15550001111", "do my bidding"),
    { id: "wamid.3", from: options.owner, type: "image" },
    text("wamid.4", options.owner, "also the tests", { context: { id: "wamid.ox1" } }),
  );
  expect(channel.receive(raw, sign(raw))).toEqual([
    { channel: "whatsapp", chat: options.owner, id: "wamid.1", text: "dply: fix the typo" },
    { channel: "whatsapp", chat: options.owner, id: "wamid.4", text: "also the tests", replyTo: "wamid.ox1" },
  ]);
  // Meta redelivering the same messages changes nothing.
  expect(channel.receive(raw, sign(raw))).toEqual([]);
});

test("sends text, quoting the message it answers", async () => {
  const bodies: Record<string, unknown>[] = [];
  const fake = (async (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)) as Record<string, unknown>);
    return new Response(JSON.stringify({ messages: [{ id: "wamid.ox1" }] }));
  }) as typeof fetch;
  const id = await new WhatsAppChannel(options, fake).send(options.owner, "On it.", "wamid.1");
  expect(id).toBe("wamid.ox1");
  expect(bodies[0]).toEqual({
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: options.owner,
    type: "text",
    text: { body: "On it.", preview_url: false },
    context: { message_id: "wamid.1" },
  });
});

test("answers Meta's handshake only with the right verify token", async () => {
  const channel = new WhatsAppChannel(options);
  const stop = new AbortController();
  const done = channel.listen(async () => {}, stop.signal);
  await new Promise((resolve) => setTimeout(resolve, 50));
  const base = `http://127.0.0.1:${options.port}/whatsapp?hub.mode=subscribe&hub.challenge=42`;
  const good = await fetch(`${base}&hub.verify_token=v`);
  expect(good.status).toBe(200);
  expect(await good.text()).toBe("42");
  expect((await fetch(`${base}&hub.verify_token=nope`)).status).toBe(403);
  const unsigned = await fetch(`http://127.0.0.1:${options.port}/whatsapp`, { method: "POST", body: delivery() });
  expect(unsigned.status).toBe(401);
  stop.abort();
  await done;
});

test("WhatsApp settings are all or nothing, and checked", () => {
  const base = { GITHUB_TOKEN: "ghp_x", OX_REPOS: "ishyverma/dply" } as NodeJS.ProcessEnv;
  const all = {
    ...base,
    WHATSAPP_TOKEN: "EAA",
    WHATSAPP_PHONE_ID: "1055",
    WHATSAPP_APP_SECRET: "shh",
    WHATSAPP_VERIFY_TOKEN: "v",
    WHATSAPP_OWNER: "+91 98765-43210",
  };
  expect(loadConfig(all).whatsapp).toEqual({ ...options, port: 4320 });
  expect(() => loadConfig({ ...all, WHATSAPP_APP_SECRET: "" })).toThrow("WHATSAPP_APP_SECRET isn't set");
  expect(() => loadConfig({ ...all, WHATSAPP_OWNER: "me" })).toThrow("isn't a phone number");
});
