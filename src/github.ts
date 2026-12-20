/**
 * GitHub over REST, from this machine. No container, no checkout, no clone.
 *
 * This is what replaces the sandbox: the agent reads a repository through the
 * API and proposes a change as a commit built from blobs. It cannot run the
 * tests, and that limit is real — see openPullRequest, which says so in the
 * body of every pull request it opens rather than letting a reader assume.
 */

const API = "https://api.github.com";
/**
 * The last line of every commit ox makes. It is how a human's commit on a
 * pull request is told apart from ox's own follow-up, which matters: only the
 * human's are a correction to learn from.
 */
export const OX_TRAILER = "Pushed-by: ox";
const isOurs = (message: string): boolean => message.split("\n").some((line) => line.trim() === OX_TRAILER);

export class GitHubError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "GitHubError";
  }
}

export interface Entry {
  path: string;
  type: "blob" | "tree";
  size?: number;
}

export interface Change {
  path: string;
  /** The whole new contents. Deleting is not supported: ox only adds and edits. */
  content: string;
  /** True for a script that must stay runnable (mode 100755). */
  executable?: boolean;
}

export class GitHub {
  constructor(
    /** A token, or something that hands out a fresh one (a GitHub App's hour-long tokens). */
    private readonly token: string | (() => Promise<string>),
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  /** The token to use right now. */
  async authToken(): Promise<string> {
    return typeof this.token === "string" ? this.token : await this.token();
  }

  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = await this.authToken();
    const response = await this.fetchImpl(`${API}${path}`, {
      ...init,
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${token}`,
        "x-github-api-version": "2022-11-28",
        // A generic client name: nothing about the user goes to GitHub.
        "user-agent": "ox",
        ...(init.body ? { "content-type": "application/json" } : {}),
        ...init.headers,
      },
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) {
      const detail = await response.text();
      throw new GitHubError(`GitHub ${response.status} on ${path}: ${detail.slice(0, 300)}`, response.status);
    }
    return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
  }

  /** Closes or reopens an issue or pull request. Never merges: that stays the owner's. */
  async setState(repo: string, number: number, state: "open" | "closed"): Promise<void> {
    await this.call(`/repos/${repo}/issues/${number}`, { method: "PATCH", body: JSON.stringify({ state }) });
  }

  async defaultBranch(repo: string): Promise<string> {
    const info = await this.call<{ default_branch: string }>(`/repos/${repo}`);
    return info.default_branch;
  }

  /** Every file in the repository at a ref. One call, so it is cheap to start from. */
  async tree(repo: string, ref: string): Promise<Entry[]> {
    const data = await this.call<{ tree: { path: string; type: string; size?: number }[]; truncated: boolean }>(
      `/repos/${repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`,
    );
    return data.tree
      .filter((entry) => entry.type === "blob" || entry.type === "tree")
      .map((entry) => ({
        path: entry.path,
        type: entry.type as "blob" | "tree",
        ...(entry.size === undefined ? {} : { size: entry.size }),
      }));
  }

  async readFile(repo: string, path: string, ref: string): Promise<string> {
    const file = await this.call<{ content?: string; encoding?: string }>(
      `/repos/${repo}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(ref)}`,
    );
    if (file.content === undefined) throw new GitHubError(`${path} is not a file`, 400);
    return Buffer.from(file.content, (file.encoding as BufferEncoding) ?? "base64").toString("utf8");
  }

  /** GitHub's code search, scoped to the repository. */
  async searchCode(repo: string, query: string): Promise<string[]> {
    const found = await this.call<{ items: { path: string }[] }>(
      `/search/code?q=${encodeURIComponent(`${query} repo:${repo}`)}&per_page=20`,
    );
    return found.items.map((item) => item.path);
  }

  /**
   * Builds a commit from whole-file contents and opens a pull request for it.
   *
   * Blob, tree, commit, ref, pull request — the long way round, because it
   * needs no working copy on this machine.
   */
  async openPullRequest(input: {
    repo: string;
    branch: string;
    base: string;
    message: string;
    title: string;
    body: string;
    changes: readonly Change[];
    draft?: boolean;
    /** Replaces the default note that the tests were not run, for changes where that is beside the point. */
    footer?: string;
  }): Promise<{ number: number; url: string }> {
    const head = await this.call<{ object: { sha: string } }>(`/repos/${input.repo}/git/ref/heads/${input.base}`);
    const sha = await this.commit(input.repo, head.object.sha, input.message, input.changes);
    await this.call(`/repos/${input.repo}/git/refs`, {
      method: "POST",
      body: JSON.stringify({ ref: `refs/heads/${input.branch}`, sha }),
    });

    const pull = await this.call<{ number: number; html_url: string }>(`/repos/${input.repo}/pulls`, {
      method: "POST",
      body: JSON.stringify({
        title: input.title,
        head: input.branch,
        base: input.base,
        draft: input.draft ?? false,
        body: `${input.body}\n\n---\n${input.footer ?? "Opened by [ox](https://github.com/ishyverma/ox). **The tests were not run** — ox edits through the GitHub API and has no machine to run them on. Check before merging."}`,
      }),
    });
    return { number: pull.number, url: pull.html_url };
  }

  /** Blobs, a tree on top of the parent, and a commit marked as ox's. Returns the commit. */
  private async commit(repo: string, parent: string, message: string, changes: readonly Change[]): Promise<string> {
    if (changes.length === 0) throw new GitHubError("Nothing to commit: no files were changed.", 400);
    const blobs = await Promise.all(
      changes.map(async (change) => {
        const blob = await this.call<{ sha: string }>(`/repos/${repo}/git/blobs`, {
          method: "POST",
          body: JSON.stringify({ content: Buffer.from(change.content, "utf8").toString("base64"), encoding: "base64" }),
        });
        return { path: change.path, mode: change.executable ? ("100755" as const) : ("100644" as const), type: "blob" as const, sha: blob.sha };
      }),
    );
    const tree = await this.call<{ sha: string }>(`/repos/${repo}/git/trees`, {
      method: "POST",
      body: JSON.stringify({ base_tree: parent, tree: blobs }),
    });
    const commit = await this.call<{ sha: string }>(`/repos/${repo}/git/commits`, {
      method: "POST",
      body: JSON.stringify({ message: `${message}\n\n${OX_TRAILER}`, tree: tree.sha, parents: [parent] }),
    });
    return commit.sha;
  }

  /**
   * An open pull request's branch, when ox can push to it: the same
   * repository, not a fork. Undefined once it is merged or closed, because a
   * follow-up to finished work is a new pull request.
   */
  async openBranch(repo: string, number: number): Promise<string | undefined> {
    const pull = await this.call<{ state: string; merged: boolean; head: { ref: string; repo: { full_name: string } | null } }>(
      `/repos/${repo}/pulls/${number}`,
    );
    if (pull.state !== "open" || pull.merged) return undefined;
    return pull.head.repo?.full_name.toLowerCase() === repo.toLowerCase() ? pull.head.ref : undefined;
  }

  /** Adds one commit to an existing branch: how a reply updates the pull request it is about. */
  async pushToBranch(input: { repo: string; branch: string; message: string; changes: readonly Change[] }): Promise<string> {
    const ref = `/repos/${input.repo}/git/ref/heads/${input.branch.split("/").map(encodeURIComponent).join("/")}`;
    const head = await this.call<{ object: { sha: string } }>(ref);
    const sha = await this.commit(input.repo, head.object.sha, input.message, input.changes);
    // Not forced: if someone pushed in the meantime this fails rather than erasing their work.
    await this.call(ref.replace("/git/ref/", "/git/refs/"), { method: "PATCH", body: JSON.stringify({ sha, force: false }) });
    return sha;
  }

  /**
   * Commits on a pull request that ox didn't make. The first commit is always
   * ox's, for pull requests opened before ox marked its commits.
   */
  private async humanCommits(repo: string, number: number): Promise<{ sha: string; commit: { message: string } }[]> {
    const commits = await this.call<{ sha: string; commit: { message: string } }[]>(`/repos/${repo}/pulls/${number}/commits?per_page=100`);
    return commits.slice(1).filter((commit) => !isOurs(commit.commit.message));
  }

  /**
   * What a human changed on top of ox's work before merging: every commit
   * that isn't ox's, as a patch. Capped, because it goes into a prompt.
   */
  async correctionDiff(repo: string, number: number, limit = 6000): Promise<string> {
    const theirs = await this.humanCommits(repo, number);
    const parts: string[] = [];
    for (const commit of theirs) {
      const detail = await this.call<{ files?: { filename: string; patch?: string }[] }>(`/repos/${repo}/commits/${commit.sha}`);
      parts.push(`# ${commit.commit.message.split("\n")[0]}`);
      for (const file of detail.files ?? []) {
        if (file.patch) parts.push(`--- ${file.filename}\n${file.patch}`);
      }
    }
    const diff = parts.join("\n");
    return diff.length > limit ? `${diff.slice(0, limit)}\n… truncated` : diff;
  }

  /** What happened to a pull request. This is the signal the memory layer learns from. */
  async pullState(repo: string, number: number): Promise<{ state: "open" | "merged" | "closed"; theirs: number }> {
    const pull = await this.call<{ state: string; merged: boolean; commits: number }>(`/repos/${repo}/pulls/${number}`);
    const state = pull.merged ? "merged" : (pull.state as "open" | "closed");
    // Only a merge is graded on edits, so only a merge pays for the commit list.
    const theirs = state === "merged" && pull.commits > 1 ? (await this.humanCommits(repo, number)).length : 0;
    return { state, theirs };
  }
}
