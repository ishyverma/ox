import { get } from "node:http";
import { createServer } from "node:net";
import { expect, test } from "vitest";
import { openDb } from "../src/memory/db.js";
import { Episodes } from "../src/memory/episodes.js";
import { MemoryStore } from "../src/memory/store.js";
import type { Services } from "../src/run.js";
import { isLocal, portTrouble, serve } from "../src/server.js";

/** A port nothing is using. */
const freePort = () =>
  new Promise<number>((done) => {
    const probe = createServer().listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => done(port));
    });
  });

const ask = (port: number, path: string, host = `localhost:${port}`) =>
  new Promise<{ status: number; headers: Record<string, unknown>; body: string }>((done, fail) => {
    get({ port, path, host: "127.0.0.1", headers: { host } }, (response) => {
      let body = "";
      response.on("data", (chunk: Buffer) => (body += chunk.toString()));
      response.on("end", () => done({ status: response.statusCode ?? 0, headers: response.headers, body }));
    }).on("error", fail);
  });

function services(): Services {
  const db = openDb(":memory:");
  const config = { repos: { dply: "https://github.com/ishyverma/dply" }, dailyBudget: 5, githubToken: "" };
  return { episodes: new Episodes(db), memories: new MemoryStore(db), config } as unknown as Services;
}

test("serves the page and its data, and turns a foreign host away", async () => {
  const port = await freePort();
  const s = services();
  const episode = s.episodes.start("dply", "fix the typo");
  const stop = serve(s, port);
  try {
    const page = await ask(port, "/");
    expect(page.status).toBe(200);
    expect(page.headers["x-frame-options"]).toBe("DENY");

    const overview = JSON.parse((await ask(port, "/api/overview")).body);
    expect(overview).toMatchObject({ owner: "ishyverma", repos: ["dply"], github: { connected: false }, stats: { total: 1, successRate: null } });
    expect(JSON.parse((await ask(port, `/api/episode?id=${episode.id}`)).body).episode.request).toBe("fix the typo");
    expect((await ask(port, "/api/episode?id=nope")).status).toBe(404);
    expect((await ask(port, "/nope")).status).toBe(404);

    const foreign = await ask(port, "/api/episodes", `evil.example:${port}`);
    expect(foreign.status).toBe(403);
    expect(foreign.body).not.toContain("typo");
  } finally {
    stop();
  }
});

test("answers only requests addressed to this machine", () => {
  for (const host of ["localhost:4319", "127.0.0.1:4319", "[::1]:4319", "LOCALHOST"]) expect(isLocal(host)).toBe(true);
  // A page whose domain was pointed at 127.0.0.1 still says its own name here.
  for (const host of ["evil.example:4319", "localhost.evil.example", "127.0.0.1.evil.example:4319", "", undefined]) expect(isLocal(host)).toBe(false);
});

test("says what to do when the port is taken", () => {
  expect(portTrouble(Object.assign(new Error("listen EADDRINUSE"), { code: "EADDRINUSE" }), 4319)).toContain("set OX_PORT");
  expect(portTrouble(new Error("no permission"), 4319)).toContain("no permission");
});
