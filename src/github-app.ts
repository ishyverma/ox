/**
 * Connecting GitHub without a token: ox as a GitHub App of your own.
 *
 * The dashboard's "Connect GitHub" sends a manifest to GitHub, which creates a
 * private app for you in one click and hands ox its credentials. You install
 * it on the repositories you choose, on GitHub's own screen, and ox works in
 * exactly those. Tokens are minted for an hour at a time and renewed as
 * needed; nothing long-lived is ever pasted anywhere. Its commits and comments
 * come from the app's own bot account.
 *
 * The credentials live in one file (~/.ox/github-app.json, readable only by
 * you). Delete it to disconnect.
 */
import { createSign, randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

const API = "https://api.github.com";

export interface AppFile {
  appId: number;
  slug: string;
  name: string;
  privateKey: string;
  htmlUrl: string;
  installationId?: number;
  /** Who installed it: comments from this account are the owner's. */
  account?: string;
}

export const APP_FILE = process.env.OX_GITHUB_APP?.trim() || join(homedir(), ".ox", "github-app.json");

/** What GitHub is asked to create: the least ox needs, and no webhook (ox polls). */
/** What ox needs to do its work; an app made before one of these was added is missing it. */
export const NEEDED: Record<string, string> = { contents: "write", pull_requests: "write", issues: "write", workflows: "write" };

export function manifest(port: number, name: string): Record<string, unknown> {
  const base = `http://localhost:${port}`;
  return {
    name,
    url: "https://github.com/ishyverma/ox",
    description: "ox, a coding agent you message: it opens pull requests and learns from what you merge. Runs on its owner's laptop.",
    hook_attributes: { url: "https://example.com/ox-polls-instead", active: false },
    redirect_url: `${base}/connect/github/created`,
    setup_url: `${base}/connect/github/installed`,
    setup_on_update: true,
    public: false,
    // Workflows: GitHub refuses any push that touches .github/workflows without it, and fixing CI often does.
    default_permissions: { ...NEEDED, metadata: "read" },
    default_events: [],
  };
}

/** A name nobody has taken yet: app names are unique across GitHub. */
export function appName(): string {
  return `ox-agent-${randomBytes(3).toString("hex")}`;
}

function base64url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

/** The app's own short proof of identity, signed with its private key. */
export function appJwt(appId: number, privateKey: string, now = Math.floor(Date.now() / 1000)): string {
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  // A minute back for clock drift; GitHub allows ten minutes at most.
  const payload = base64url(JSON.stringify({ iat: now - 60, exp: now + 540, iss: appId }));
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${payload}`);
  return `${header}.${payload}.${base64url(signer.sign(privateKey))}`;
}

export class GitHubApp {
  private file: AppFile | undefined;
  private cached: { token: string; until: number } | undefined;

  constructor(
    private readonly path = APP_FILE,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    this.file = this.read();
  }

  private read(): AppFile | undefined {
    if (!existsSync(this.path)) return undefined;
    try {
      return JSON.parse(readFileSync(this.path, "utf8")) as AppFile;
    } catch {
      return undefined;
    }
  }

  private write(file: AppFile): void {
    mkdirSync(dirname(this.path), { recursive: true });
    writeFileSync(this.path, JSON.stringify(file, null, 2), { mode: 0o600 });
    chmodSync(this.path, 0o600);
    this.file = file;
    this.cached = undefined;
  }

  get app(): AppFile | undefined {
    return this.file;
  }

  /** Created and installed: ox can work. */
  get ready(): boolean {
    return this.file?.installationId !== undefined;
  }

  private async call<T>(path: string, auth: string, init: RequestInit = {}): Promise<T> {
    const response = await this.fetchImpl(`${API}${path}`, {
      ...init,
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${auth}`,
        "x-github-api-version": "2022-11-28",
        "user-agent": "ox",
      },
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`GitHub ${response.status} on ${path}: ${(await response.text()).slice(0, 200)}`);
    return (await response.json()) as T;
  }

  /** Step 1 done: GitHub created the app and gives its credentials once, for this code. */
  async created(code: string): Promise<AppFile> {
    const response = await this.fetchImpl(`${API}/app-manifests/${encodeURIComponent(code)}/conversions`, {
      method: "POST",
      headers: { accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "ox" },
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`GitHub ${response.status} creating the app: ${(await response.text()).slice(0, 200)}`);
    const app = (await response.json()) as { id: number; slug: string; name: string; pem: string; html_url: string };
    const file: AppFile = { appId: app.id, slug: app.slug, name: app.name, privateKey: app.pem, htmlUrl: app.html_url };
    this.write(file);
    return file;
  }

  /** What the app may do, as GitHub has it: permissions can only be changed on GitHub's site. */
  async permissions(): Promise<Record<string, string>> {
    const file = this.file;
    if (!file) return {};
    const app = await this.call<{ permissions?: Record<string, string> }>("/app", appJwt(file.appId, file.privateKey));
    return app.permissions ?? {};
  }

  /** Forgets this app, keeping a copy beside it, so the next sign-in makes a fresh one. */
  forget(): void {
    if (!this.file || !existsSync(this.path)) return;
    renameSync(this.path, `${this.path}.${Date.now()}.old`);
    this.file = undefined;
    this.cached = undefined;
  }

  /** Where to send the owner to choose repositories. */
  installUrl(): string | undefined {
    return this.file ? `https://github.com/apps/${this.file.slug}/installations/new` : undefined;
  }

  /**
   * Step 2 done: installed. The id comes from a browser redirect, so it is
   * checked with GitHub: only an installation of this app is accepted.
   */
  async installed(installationId: number): Promise<AppFile> {
    const file = this.file;
    if (!file) throw new Error("There is no ox app yet. Start again from Connect GitHub.");
    const installation = await this.call<{ id: number; account: { login: string } | null }>(
      `/app/installations/${installationId}`,
      appJwt(file.appId, file.privateKey),
    );
    const next: AppFile = { ...file, installationId: installation.id, ...(installation.account ? { account: installation.account.login } : {}) };
    this.write(next);
    return next;
  }

  /** A token for the installation, renewed five minutes before it expires. */
  async token(): Promise<string> {
    const file = this.file;
    if (!file?.installationId) throw new Error("GitHub isn't connected. Open the dashboard and press Connect GitHub.");
    if (this.cached && this.cached.until > Date.now()) return this.cached.token;
    const made = await this.call<{ token: string; expires_at: string }>(
      `/app/installations/${file.installationId}/access_tokens`,
      appJwt(file.appId, file.privateKey),
      { method: "POST" },
    );
    this.cached = { token: made.token, until: Date.parse(made.expires_at) - 5 * 60_000 };
    return made.token;
  }

  /** The repositories the owner chose, as "owner/name". */
  async repositories(): Promise<string[]> {
    const token = await this.token();
    const names: string[] = [];
    for (let page = 1; page <= 10; page++) {
      const data = await this.call<{ repositories: { full_name: string }[] }>(`/installation/repositories?per_page=100&page=${page}`, token);
      names.push(...data.repositories.map((repo) => repo.full_name));
      if (data.repositories.length < 100) break;
    }
    return names;
  }
}
