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

/** How far back a fresh start looks for requests nobody answered. */
const LOOK_BACK_MS = 24 * 60 * 60_000;
const PAGE = 100;
const AT_ONCE = 6;

interface Comment {
  id: number;
  body: string;
  user: { login: string } | null;
  issue_url: string;
  created_at: string;
  updated_at: string;
  reactions?: { eyes?: number };
}

/** Where ox is in one repository's comments. */
interface Cursor {
  since: string;
  etag?: string | undefined;
  nextEtag?: string | undefined;
}

interface Issue {
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  pull_request?: unknown;
  state: string;
}

/**
 * Whether ox already dealt with a comment: it left its 👀, or it wrote on the
 * same issue afterwards. The second matters because GitHub drops the reactions
 * of a deleted app but keeps its comments.
 */
function answered(comment: Comment, all: Comment[]): boolean {
  return (
    (comment.reactions?.eyes ?? 0) > 0 ||
    all.some((other) => other.issue_url === comment.issue_url && other.created_at > comment.created_at && other.body.includes(MARK))
  );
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
    const response = await this.request(path, init);
    return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
  }

  private async request(path: string, init: RequestInit = {}): Promise<Response> {
    const token = typeof this.token === "string" ? this.token : await this.token();
    const response = await this.fetchImpl(path.startsWith("http") ? path : `${API}${path}`, {
      ...init,
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${token}`,
        "x-github-api-version": "2022-11-28",
        "user-agent": "ox",
        ...(init.body ? { "content-type": "application/json" } : {}),
        ...(init.headers as Record<string, string> | undefined),
      },
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok && response.status !== 304) throw new Error(`GitHub ${response.status} on ${path.replace(API, "")}: ${(await response.text()).slice(0, 200)}`);
    return response;
  }

  async connect(): Promise<string> {
    this.login = (await this.owner().catch(() => undefined)) ?? "";
    return this.login ? `comments from ${this.login} that start with /ox` : "comments that start with /ox (once GitHub is connected)";
  }

  /** The text after /ox, or undefined when the comment isn't for ox. */
  static asked(body: string): string | undefined {
    if (body.includes(MARK)) return undefined;
    const match = body.match(TRIGGER);
    if (!match || match.index === undefined) return undefined;
    return body.slice(match.index + match[0].length).trim();
  }

  /**
   * New comments in one repository since its cursor. The URL stays the same
   * until something changes, so GitHub answers 304 with the saved ETag, and a
   * 304 doesn't count against the hourly limit: a hundred quiet repositories
   * cost nothing.
   */
  private async changed(slug: string, cursor: Cursor): Promise<Comment[] | undefined> {
    const response = await this.request(
      `/repos/${slug}/issues/comments?since=${encodeURIComponent(cursor.since)}&sort=updated&direction=asc&per_page=${PAGE}`,
      cursor.etag ? { headers: { "if-none-match": cursor.etag } } : {},
    );
    if (response.status === 304) return undefined;
    cursor.nextEtag = response.headers.get("etag") ?? undefined;
    return (await response.json()) as Comment[];
  }

  async listen(onMessage: (message: Message) => Promise<void>, signal: AbortSignal): Promise<void> {
    const started = new Date().toISOString();
    // Look back a day, so a comment written while ox was off or restarting is still picked up.
    const lookBack = new Date(Date.now() - LOOK_BACK_MS).toISOString();
    const cursors = new Map<string, Cursor>();
    while (!signal.aborted) {
      if (!this.login) this.login = (await this.owner().catch(() => undefined)) ?? "";
      if (this.login) {
        const waiting = Object.entries(this.repos);
        // A few at a time: one by one, a hundred repositories take most of a minute.
        const worker = async () => {
          for (let next = waiting.shift(); next && !signal.aborted; next = waiting.shift()) {
            const [label, url] = next;
            const slug = url.replace("https://github.com/", "");
            const cursor = cursors.get(slug) ?? { since: lookBack };
            cursors.set(slug, cursor);
            try {
              await this.poll(label, slug, cursor, started, onMessage);
              this.warned.delete(slug);
            } catch (error) {
              // The cursor hasn't moved, so nothing is lost: the next round asks again.
              this.warnOnce(slug, error);
            }
          }
        };
        await Promise.all(Array.from({ length: AT_ONCE }, worker));
      }
      await pause(this.everyMs, signal);
    }
  }

  private async poll(label: string, slug: string, cursor: Cursor, started: string, onMessage: (message: Message) => Promise<void>): Promise<void> {
    const comments = await this.changed(slug, cursor);
    if (!comments) return;
    for (const comment of comments) {
      if (this.seen.has(comment.id) || comment.user?.login !== this.login) continue;
      const asked = GitHubChannel.asked(comment.body);
      // From before this start: only if ox never got to it.
      if (asked === undefined || (comment.created_at < started && answered(comment, comments))) {
        // Not remembered when it isn't a request: an edit may still add /ox.
        if (asked !== undefined) this.seen.add(comment.id);
        continue;
      }
      const issue = await this.call<Issue>(comment.issue_url);
      this.seen.add(comment.id);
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
    // Everything on this page is dealt with. Move on only when the page was full; otherwise
    // keep the same question, so GitHub can answer "nothing changed" for free.
    const last = comments.at(-1);
    if (comments.length === PAGE && last && last.updated_at !== cursor.since) {
      cursor.since = last.updated_at;
      delete cursor.etag;
    } else if (cursor.nextEtag) cursor.etag = cursor.nextEtag;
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
