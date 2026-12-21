/**
 * The dashboard: a local page showing what ox has done and what it has learned.
 *
 * Bound to localhost and read-only. There is no authentication because there is
 * nothing to authenticate — if someone is on your loopback interface, they have
 * your laptop. Binding to 0.0.0.0 would change that, which is why it does not.
 */
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { connectRoute } from "./connect.js";
import { live } from "./live.js";
import { PAGE } from "./ui.js";
import { startOfToday, type Services } from "./run.js";

/**
 * Whether a request was really addressed to this machine. A web page can point
 * its own domain at 127.0.0.1 and have the browser read a local server through
 * it (DNS rebinding); the Host header still names that domain, so it gives the
 * page away.
 */
export function isLocal(host: string | undefined): boolean {
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host ?? "");
}

/** Why the dashboard couldn't start, and what to do about it. */
export function portTrouble(error: NodeJS.ErrnoException, port: number): string {
  if (error.code === "EADDRINUSE") {
    return `Port ${port} is already in use, probably by another ox.\nStop that one, or set OX_PORT to a different port.`;
  }
  return `The dashboard couldn't start: ${error.message}`;
}

export function serve(services: Services, port: number, options: { demo?: boolean } = {}): () => void {
  const server = createServer((request, response) => {
    void route(services, request, response, options.demo === true).catch(() => send(response, 500, { error: "something broke" }));
  });
  server.on("error", (error: NodeJS.ErrnoException) => {
    console.error(portTrouble(error, port));
    process.exit(1);
  });
  // Localhost only. Deliberate: see the note at the top of this file.
  server.listen(port, "127.0.0.1");
  // Close open keep-alive connections too: a dashboard polling every second would
  // otherwise hold the process open after Ctrl-C.
  return () => {
    server.close();
    server.closeAllConnections();
  };
}

async function route(services: Services, request: IncomingMessage, response: ServerResponse, demo: boolean): Promise<void> {
  // No other site may put the dashboard in a frame, or have its files read as another type.
  response.setHeader("x-frame-options", "DENY");
  response.setHeader("x-content-type-options", "nosniff");
  if (!isLocal(request.headers.host)) {
    send(response, 403, { error: "the dashboard only answers on localhost" });
    return;
  }
  const url = new URL(request.url ?? "/", "http://localhost");
  const repo = url.searchParams.get("repo") ?? undefined;

  if (url.pathname === "/") {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(PAGE);
    return;
  }

  // Connect GitHub: the manifest form, and where GitHub sends the browser back.
  const form = request.method === "POST" && url.pathname.startsWith("/connect/") ? await body(request) : "";
  const connect = await connectRoute(url, demo ? undefined : services.githubApp, services.config, services.onGitHubConnected, request.method ?? "GET", form).catch((error: unknown) => ({
    status: 500,
    html: `<!doctype html><meta charset="utf-8"><body style="font:14px system-ui;background:#0a0a0b;color:#ecebe8;padding:40px">That didn't work: ${String(error instanceof Error ? error.message : error).replace(/[<>&]/g, "")}. <a style="color:#ecebe8" href="/connect/github">Try again</a>.</body>`,
  }));
  if (connect) {
    if ("location" in connect && connect.location) {
      response.writeHead(connect.status, { location: connect.location });
      response.end();
    } else {
      response.writeHead(connect.status, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      response.end(connect.html ?? "");
    }
    return;
  }

  // The landing page's fonts, so the dashboard looks the same without a CDN.
  if (url.pathname === "/brand/ox-avatar.png") {
    avatar ??= readFile(new URL("../site/brand/ox-avatar.png", import.meta.url)).catch(() => Buffer.alloc(0));
    response.writeHead(200, { "content-type": "image/png", "cache-control": "max-age=86400" });
    response.end(await avatar);
    return;
  }

  if (url.pathname === "/fonts/figtree.woff2") {
    woff ??= readFile(new URL("../site/fonts/figtree.woff2", import.meta.url)).catch(() => Buffer.alloc(0));
    response.writeHead(200, { "content-type": "font/woff2", "cache-control": "max-age=31536000, immutable" });
    response.end(await woff);
    return;
  }
  if (url.pathname === "/font.css") {
    fonts ??= readFile(new URL("../site/font.css", import.meta.url), "utf8").catch(() => "");
    response.writeHead(200, { "content-type": "text/css; charset=utf-8", "cache-control": "max-age=3600" });
    response.end(await fonts);
    return;
  }

  // Everything about one task: what it started with, what it learned, how it was graded.
  if (url.pathname === "/api/episode") {
    const id = url.searchParams.get("id") ?? "";
    const episode = services.episodes.get(id);
    if (!episode) {
      send(response, 404, { error: "no such task" });
      return;
    }
    send(response, 200, {
      episode,
      channel: services.episodes.channelOf(id) ?? null,
      recalled: services.memories.recalledBy(id),
      learned: services.memories.list(undefined, true).filter((note) => note.sourceId === id),
      correction: services.episodes.correctionOf(id) ?? null,
    });
    return;
  }

  // A whole conversation: each message and what ox did with it, oldest first.
  if (url.pathname === "/api/conversation") {
    const id = url.searchParams.get("id") ?? "";
    const turns = services.episodes.conversation(id);
    send(response, 200, {
      channel: turns[0] ? (services.episodes.channelOf(turns[0].id) ?? null) : null,
      turns: turns.map((episode) => ({ episode, trace: live.get(episode.id) ?? services.episodes.trace(episode.id) ?? null })),
    });
    return;
  }

  // What a task is thinking, saying and doing: live while it runs, saved after.
  if (url.pathname === "/api/trace") {
    const id = url.searchParams.get("id") ?? "";
    send(response, 200, live.get(id) ?? services.episodes.trace(id) ?? null);
    return;
  }

  if (url.pathname === "/api/overview") {
    const stats = services.episodes.stats(repo);
    const memories = services.memories.list(repo);
    const graded = stats.merged + countClosed(services, repo);
    // One card per repository, like the wallets on a bank dashboard.
    const repoStats = Object.entries(services.config.repos).map(([name, link]) => {
      const each = services.episodes.stats(name);
      const closed = countClosed(services, name);
      const latest = services.episodes.recent(1, name)[0];
      return {
        name,
        url: link,
        tasks: each.total,
        merged: each.merged,
        graded: each.merged + closed,
        notes: services.memories.list(name).length,
        ...(latest ? { lastAt: latest.startedAt } : {}),
      };
    });
    // The greeting uses the owner of the first repository: it is the one name
    // ox actually knows, and it needs no network call to find it.
    const first = Object.values(services.config.repos)[0];
    const owner = first ? (first.replace("https://github.com/", "").split("/")[0] ?? "") : "";
    const app = services.githubApp;
    send(response, 200, {
      demo,
      owner,
      github: demo
        ? { connected: true, via: "demo" }
        : app?.ready
          ? { connected: true, via: "app", name: app.app?.slug ?? "" }
          : services.config.githubToken
            ? { connected: true, via: "token" }
            : { connected: false },
      repos: Object.keys(services.config.repos),
      repoStats,
      stats: {
        ...stats,
        spentToday: services.episodes.spentSince(startOfToday()),
        dailyBudget: services.config.dailyBudget,
        // Only graded work counts: an open pull request is not yet a success.
        successRate: graded === 0 ? null : stats.merged / graded,
        graded,
      },
      memory: {
        live: memories.length,
        byKind: tally(memories.map((note) => note.kind)),
        proved: memories.filter((note) => note.helped > 0).length,
        suspect: memories.filter((note) => note.hurt > 0).length,
      },
    });
    return;
  }

  if (url.pathname === "/api/curve") {
    send(response, 200, services.episodes.curve(repo));
    return;
  }

  if (url.pathname === "/api/episodes") {
    send(response, 200, services.episodes.recent(60, repo));
    return;
  }

  if (url.pathname === "/api/memories") {
    const includeRetired = url.searchParams.get("retired") === "1";
    send(response, 200, services.memories.list(repo, includeRetired));
    return;
  }

  // Shows what a given task would actually be told before it starts — the
  // single most useful view when memory is behaving oddly.
  if (url.pathname === "/api/recall") {
    const about = url.searchParams.get("about") ?? "";
    const target = repo ?? Object.keys(services.config.repos)[0];
    send(response, 200, target && about ? services.memories.recall(target, about) : []);
    return;
  }

  send(response, 404, { error: "no such thing" });
}

let woff: Promise<Buffer> | undefined;
let avatar: Promise<Buffer> | undefined;
let fonts: Promise<string> | undefined;

function countClosed(services: Services, repo?: string): number {
  return services.episodes.recent(500, repo).filter((episode) => episode.verdict === "closed" || episode.verdict === "reverted").length;
}

function tally(values: readonly string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
  return counts;
}

function send(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  response.end(JSON.stringify(body));
}

/** A small form body, capped: the only POST the dashboard takes is a one-field form. */
function body(request: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let text = "";
    request.on("data", (chunk: Buffer) => {
      if (text.length < 4096) text += chunk.toString("utf8");
    });
    request.on("end", () => resolve(text));
    request.on("error", () => resolve(""));
  });
}
