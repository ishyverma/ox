/**
 * GitHub as a channel: write `/ox fix the flaky test` in a comment on an issue
 * or pull request, in a repository ox works in, and it does the work there.
 *
 * Polled, not a webhook, so nothing on this laptop has to be reachable from
 * the internet. Only comments from the token's own account count: on a public
 * repository anyone can comment, and a stranger must not be able to spend the
 * owner's plan or open pull requests in their name.
 *
 * "/ox", not "@ox": an @-mention notifies whoever owns that GitHub username.
 *
 * A chat here is one issue or pull request ("owner/name#12"); ox's status and
 * reply are comments on it, and its status comment updates in place.
 */
import { pause, type Channel, type Message } from "./channel.js";

const API = "https://api.github.com";
/** Hidden in every comment ox writes, so it never reads its own words as a request. */
const MARK = "<!-- ox -->";
const TRIGGER = /(^|\s)\/ox\b[:,]?\s*/i;

interface Comment {
  id: number;
  body: string;
  user: { login: string } | null;
  issue_url: string;
  created_at: string;
}

interface Issue {
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  pull_request?: unknown;
  state: string;
}

export class GitHubChannel implements Channel {
  readonly name = "github";
  readonly markdown = true;
  readonly threaded = true;
  private login = "";
  private readonly seen = new Set<number>();
  private readonly warned = new Set<string>();

  constructor(
    /** A token, or a source of fresh ones (a connected GitHub App). */
    private readonly token: string | (() => Promise<string>),
    /** Short name → "owner/name". Read on every poll, so repositories connected later are watched too. */
    private readonly repos: Record<string, string>,
    /** Whose comments count. Asked again until it is known: GitHub may be connected after ox starts. */
    private readonly owner: () => Promise<string | undefined> = async () => undefined,
    private readonly everyMs = 30_000,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = typeof this.token === "string" ? this.token : await this.token();
    const response = await this.fetchImpl(path.startsWith("http") ? path : `${API}${path}`, {
      ...init,
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${token}`,
        "x-github-api-version": "2022-11-28",
        "user-agent": "ox",
        ...(init.body ? { "content-type": "application/json" } : {}),
      },
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`GitHub ${response.status} on ${path.replace(API, "")}: ${(await response.text()).slice(0, 200)}`);
    return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
  }

  async connect(): Promise<string> {
    this.login = (await this.owner().catch(() => undefined)) ?? "";
    return this.login ? `comments from ${this.login} that start with /ox` : "comments that start with /ox (once GitHub is connected)";
  }

  /** The text after /ox, or undefined when the comment isn't for ox. */
  static request(body: string): string | undefined {
    if (body.includes(MARK)) return undefined;
    const match = body.match(TRIGGER);
    if (!match || match.index === undefined) return undefined;
    return body.slice(match.index + match[0].length).trim();
  }

  async listen(onMessage: (message: Message) => Promise<void>, signal: AbortSignal): Promise<void> {
    // Only what is written from now on: an old /ox comment is not a new request.
    let since = new Date().toISOString();
    while (!signal.aborted) {
      const checkedAt = new Date().toISOString();
      if (!this.login) this.login = (await this.owner().catch(() => undefined)) ?? "";
      if (!this.login) {
        since = checkedAt;
        await pause(this.everyMs, signal);
        continue;
      }
      for (const [label, url] of Object.entries(this.repos)) {
        const slug = url.replace("https://github.com/", "");
        let comments: Comment[] = [];
        try {
          comments = await this.call<Comment[]>(`/repos/${slug}/issues/comments?since=${encodeURIComponent(since)}&sort=created&direction=asc&per_page=50`);
        } catch (error) {
          this.warnOnce(slug, error);
          continue;
        }
        for (const comment of comments) {
          if (this.seen.has(comment.id) || comment.user?.login !== this.login) continue;
          this.seen.add(comment.id);
          const asked = GitHubChannel.request(comment.body);
          if (asked === undefined) continue;
          const issue = await this.call<Issue>(comment.issue_url).catch(() => undefined);
          if (!issue) continue;
          await this.react(slug, comment.id);
          const pullRequest = issue.pull_request && issue.state === "open" ? await this.branchOf(slug, issue.number) : undefined;
          const where = issue.pull_request ? "pull request" : "issue";
          const context = `On GitHub ${where} #${issue.number}, "${issue.title}":\n${(issue.body ?? "").slice(0, 3000)}\n\nThe owner's comment: ${asked || "(no words after /ox: do what the " + where + " asks)"}`;
          void onMessage({
            channel: this.name,
            chat: `${slug}#${issue.number}`,
            id: String(comment.id),
            text: `${label}: ${context}`,
            ...(pullRequest ? { pullRequest } : {}),
          });
        }
      }
      since = checkedAt;
      await pause(this.everyMs, signal);
    }
  }

  /** The branch of an open pull request in the same repository; a fork's branch can't be pushed to. */
  private async branchOf(slug: string, number: number): Promise<Message["pullRequest"]> {
    try {
      const pull = await this.call<{ html_url: string; head: { ref: string; repo: { full_name: string } | null } }>(`/repos/${slug}/pulls/${number}`);
      if (pull.head.repo?.full_name !== slug) return undefined;
      return { number, url: pull.html_url, branch: pull.head.ref };
    } catch {
      return undefined;
    }
  }

  private async react(slug: string, commentId: number): Promise<void> {
    await this.call(`/repos/${slug}/issues/comments/${commentId}/reactions`, { method: "POST", body: JSON.stringify({ content: "eyes" }) }).catch(() => {});
  }

  private warnOnce(slug: string, error: unknown): void {
    if (this.warned.has(slug)) return;
    this.warned.add(slug);
    const detail = error instanceof Error ? error.message : String(error);
    const hint = detail.includes(" 403 ") || detail.includes(" 404 ") ? " Give the GitHub token Issues: Read and write for this repository." : "";
    console.error(`github: can't read comments in ${slug}. ${detail.split(":")[0]}.${hint}`);
  }

  async send(chat: string, text: string): Promise<string> {
    const [slug, number] = chat.split("#");
    const made = await this.call<{ id: number }>(`/repos/${slug}/issues/${number}/comments`, {
      method: "POST",
      body: JSON.stringify({ body: `${text}\n\n${MARK}` }),
    });
    this.seen.add(made.id);
    return String(made.id);
  }

  async edit(chat: string, id: string, text: string): Promise<void> {
    const [slug] = chat.split("#");
    await this.call(`/repos/${slug}/issues/comments/${id}`, { method: "PATCH", body: JSON.stringify({ body: `${text}\n\n${MARK}` }) });
  }

  async busy(): Promise<void> {
    // The 👀 reaction on the comment already says ox has it.
  }
}
