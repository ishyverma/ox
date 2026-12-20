/**
 * Where ox's GitHub access comes from, and the pages that set it up.
 *
 * A connected GitHub App wins; a GITHUB_TOKEN still works for those who'd
 * rather paste one. The repositories are the app installation's, plus any
 * listed in OX_REPOS.
 */
import { randomBytes } from "node:crypto";
import type { Config } from "./config.js";
import { appName, manifest, NEEDED, type GitHubApp } from "./github-app.js";

/** The token to use for each call: the app's when it is connected, else the configured one. */
export function githubAuth(app: GitHubApp, config: Config): () => Promise<string> {
  return async () => {
    if (app.ready) return app.token();
    if (config.githubToken) return config.githubToken;
    throw new Error(`GitHub isn't connected yet. Open http://localhost:${config.port}/connect/github and press Connect GitHub.`);
  };
}

/** Whose comments count on GitHub: whoever installed the app, or the token's owner. */
export async function ownerLogin(app: GitHubApp, auth: () => Promise<string>): Promise<string | undefined> {
  if (app.ready) return app.app?.account;
  try {
    const response = await fetch("https://api.github.com/user", {
      headers: { authorization: `Bearer ${await auth()}`, accept: "application/vnd.github+json", "user-agent": "ox" },
      signal: AbortSignal.timeout(15_000),
    });
    return response.ok ? ((await response.json()) as { login: string }).login : undefined;
  } catch {
    return undefined;
  }
}

const fromApp = new Set<string>();

/**
 * Brings `config.repos` in line with the installation: added repositories
 * appear, removed ones go. Repositories from OX_REPOS are never removed.
 * Changes the object in place, so everything holding it sees the change.
 */
export async function syncRepos(app: GitHubApp, config: Config): Promise<string[]> {
  if (!app.ready) return [];
  const names = await app.repositories();
  const now = new Set<string>();
  for (const name of names) {
    const short = name.split("/")[1]!.toLowerCase();
    const label = config.repos[short] && config.repos[short] !== `https://github.com/${name}` ? name.toLowerCase().replace("/", "-") : short;
    config.repos[label] = `https://github.com/${name}`;
    now.add(label);
  }
  for (const label of fromApp) if (!now.has(label)) delete config.repos[label];
  fromApp.clear();
  for (const label of now) fromApp.add(label);
  const all = Object.keys(config.repos);
  if (all.length === 1) config.defaultRepo = all[0]!;
  else if (config.defaultRepo && !config.repos[config.defaultRepo]) delete config.defaultRepo;
  return names;
}

/** States handed to GitHub with the manifest, so only a flow started here can finish here. */
const states = new Set<string>();

const esc = (text: string) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function page(title: string, body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)} · ox</title>
<link rel="stylesheet" href="/font.css"><style>
:root { color-scheme: dark; --ease-out: cubic-bezier(0.23, 1, 0.32, 1); }
body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #0a0a0b; color: #ecebe8; font: 400 14px/1.55 "Figtree", system-ui, sans-serif; -webkit-font-smoothing: antialiased; }
main { width: min(440px, 100% - 40px); animation: rise .4s var(--ease-out) both; }
@keyframes rise { from { opacity: 0; transform: translateY(8px); filter: blur(3px); } }
h1 { font-size: 22px; letter-spacing: -.02em; margin: 18px 0 8px; font-weight: 650; }
p { color: #9a978f; margin: 0 0 14px; }
b { color: #ecebe8; font-weight: 600; }
ol { color: #9a978f; padding-left: 18px; margin: 0 0 22px; } li { margin: 4px 0; }
.btn { all: unset; box-sizing: border-box; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 9px; height: 44px; padding: 0 18px; border-radius: 11px; background: #ecebe8; color: #0a0a0b; font-weight: 650; font-size: 14.5px; text-decoration: none; transition: transform .16s var(--ease-out); }
.btn:active { transform: scale(.97); }
.btn.ghost { background: transparent; color: #ecebe8; border: 1px solid #2e2e32; }
.row { display: flex; gap: 10px; flex-wrap: wrap; }
.repos { list-style: none; padding: 0; margin: 0 0 22px; border: 1px solid #232326; border-radius: 12px; overflow: hidden; }
.repos li { margin: 0; padding: 10px 14px; border-top: 1px solid #232326; font: 500 13px/1.4 ui-monospace, Menlo, monospace; color: #d6d4cf; }
.repos li:first-child { border-top: 0; }
.repos li.more { color: #8a877f; font-family: inherit; }
.mark { width: 44px; height: 44px; border-radius: 12px; background: #19191c; display: grid; place-items: center; }
.mark svg { width: 26px; height: 26px; }
small { color: #8a877f; }
.face { display: flex; gap: 12px; align-items: flex-start; margin: 26px 0 12px; padding-top: 20px; border-top: 1px solid #232326; }
.face img { border-radius: 50%; flex: none; }
.face p { margin: 0; }
</style></head><body><main>
<div class="mark"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#ecebe8" d="M12 .3a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.4-1.8-1.4-1.8-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-5.9 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0C17.3 4.7 18.3 5 18.3 5c.7 1.7.3 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0 0 12 .3"/></svg></div>
${body}
</main></body></html>`;
}

/** The connect pages. Returns undefined for any path that isn't one of them. */
export async function connectRoute(
  url: URL,
  app: GitHubApp | undefined,
  config: Config,
  onConnected: (() => Promise<void>) | undefined,
  method = "GET",
  form = "",
): Promise<{ status: number; html?: string; location?: string } | undefined> {
  if (!url.pathname.startsWith("/connect/github")) return undefined;
  if (!app) return { status: 404, html: page("Not here", "<h1>Not in the demo</h1><p>Run <b>ox serve</b> to connect GitHub.</p>") };

  if (url.pathname === "/connect/github/created") {
    const code = url.searchParams.get("code") ?? "";
    const state = url.searchParams.get("state") ?? "";
    if (!code || !states.has(state)) {
      return { status: 400, html: page("Start again", '<h1>That link has expired</h1><p>Start again from the beginning.</p><a class="btn" href="/connect/github">Connect GitHub</a>') };
    }
    states.delete(state);
    await app.created(code);
    return { status: 302, location: app.installUrl()! };
  }

  // Start over with a fresh app. A POST carrying a state this page handed out, so no other site can do it.
  if (url.pathname === "/connect/github/reset") {
    const state = new URLSearchParams(form).get("state") ?? "";
    if (method !== "POST" || !states.has(state)) return { status: 302, location: "/connect/github" };
    states.delete(state);
    app.forget();
    return { status: 302, location: "/connect/github" };
  }

  if (url.pathname === "/connect/github/installed") {
    const id = Number(url.searchParams.get("installation_id"));
    if (!Number.isInteger(id) || id <= 0) return { status: 302, location: "/connect/github" };
    await app.installed(id);
    await onConnected?.();
    return { status: 302, location: "/connect/github?done=1" };
  }

  // The page itself: where you are in the two steps.
  if (app.ready) {
    const names = Object.values(config.repos).map((link) => link.replace("https://github.com/", ""));
    const done = url.searchParams.get("done") === "1";
    // An app made before ox needed something can't be given it from here: say so, and offer both ways out.
    const has = await app.permissions().catch(() => ({}) as Record<string, string>);
    const missing = Object.keys(NEEDED).filter((name) => has[name] !== "write");
    if (missing.length > 0) {
      const state = randomBytes(16).toString("hex");
      states.add(state);
      const words = missing.map((name) => name.replace("_", " ")).join(" and ");
      return {
        status: 200,
        html: page(
          "One permission missing",
          `<h1>Your ox app needs one more permission</h1>
<p><b>${esc(app.app!.slug)}</b> was made before ox needed <b>${esc(words)}</b>. Without it GitHub refuses some pushes, like fixes to GitHub Actions.</p>
<ol><li>Add it on GitHub: set it to <b>Read and write</b> and save.</li><li>GitHub asks you to accept it on the installation; accept.</li></ol>
<div class="row"><a class="btn" href="https://github.com/settings/apps/${esc(app.app!.slug)}/permissions">Add it on GitHub</a>
<form method="post" action="/connect/github/reset"><input type="hidden" name="state" value="${state}"><button class="btn ghost" type="submit">Start over with a new app</button></form></div>
<p style="margin-top:16px"><small>Starting over makes a fresh app with everything ox needs, and you choose the repositories again. Then delete the old app from your GitHub settings.</small></p>`,
        ),
      };
    }
    return {
      status: 200,
      html: page(
        "GitHub connected",
        `<h1>${done ? "Connected. ox can start working." : "GitHub is connected"}</h1>
<p>ox works as <b>${esc(app.app!.slug)}[bot]</b> in ${names.length === 1 ? "this repository" : `these ${names.length} repositories`}. Message it, or write <b>/ox</b> in a comment on GitHub.</p>
<ul class="repos">${names.slice(0, 5).map((n) => `<li>${esc(n)}</li>`).join("") || "<li>None yet</li>"}${names.length > 5 ? `<li class="more">and ${names.length - 5} more</li>` : ""}</ul>
<div class="row"><a class="btn" href="/">Open the dashboard</a><a class="btn ghost" href="https://github.com/settings/installations/${app.app!.installationId}">Change repositories</a></div>
<div class="face"><img src="/brand/ox-avatar.png" alt="" width="44" height="44"><p><b>Give the bot its face.</b> GitHub only takes an app's picture as an upload on its settings page, so this is the one step ox can't do for you.</p></div>
<div class="row"><a class="btn ghost" href="/brand/ox-avatar.png" download="ox-avatar.png">Download the picture</a><a class="btn ghost" href="https://github.com/settings/apps/${esc(app.app!.slug)}#display-information" target="_blank" rel="noreferrer">Upload it on GitHub</a></div>`,
      ),
    };
  }
  if (app.app) {
    return {
      status: 200,
      html: page(
        "Choose repositories",
        `<h1>One more step</h1><p>Your ox app <b>${esc(app.app.slug)}</b> exists. Install it on the repositories you want ox to work in.</p>
<a class="btn" href="${esc(app.installUrl()!)}">Choose repositories</a>`,
      ),
    };
  }
  const state = randomBytes(16).toString("hex");
  states.add(state);
  const json = JSON.stringify(manifest(config.port, appName()));
  return {
    status: 200,
    html: page(
      "Connect GitHub",
      `<h1>Sign in with GitHub</h1>
<p>No token to copy. GitHub makes a private ox app that is yours. It works as its own bot, so its pull requests and replies don't come from your account.</p>
<ol><li>Sign in and confirm on GitHub.</li><li>Choose <b>All repositories</b> or only the ones you pick. You can change this any time.</li><li>You're back here, and ox can work.</li></ol>
<form method="post" action="https://github.com/settings/apps/new?state=${state}">
<input type="hidden" name="manifest" value="${esc(json)}">
<button class="btn" type="submit">Sign in with GitHub</button>
</form>
<p style="margin-top:16px"><small>It can read and write code, pull requests and issues in the repositories you choose, nothing else. Delete ~/.ox/github-app.json to disconnect.</small></p>`,
    ),
  };
}
