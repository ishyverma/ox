/**
 * GitHub over REST, from this machine. No container, no checkout, no clone.
 *
 * This is what replaces the sandbox: the agent reads a repository through the
 * API and proposes a change as a commit built from blobs. It cannot run the
 * tests, and that limit is real — see openPullRequest, which says so in the
 * body of every pull request it opens rather than letting a reader assume.
 */

const API = "https://api.github.com";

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
}

export class GitHub {
  constructor(
    private readonly token: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await this.fetchImpl(`${API}${path}`, {
      ...init,
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${this.token}`,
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
    if (input.changes.length === 0) throw new GitHubError("Nothing to commit: no files were changed.", 400);

    const head = await this.call<{ object: { sha: string } }>(`/repos/${input.repo}/git/ref/heads/${input.base}`);
    const baseSha = head.object.sha;

    const blobs = await Promise.all(
      input.changes.map(async (change) => {
        const blob = await this.call<{ sha: string }>(`/repos/${input.repo}/git/blobs`, {
          method: "POST",
          body: JSON.stringify({ content: Buffer.from(change.content, "utf8").toString("base64"), encoding: "base64" }),
        });
        return { path: change.path, mode: "100644" as const, type: "blob" as const, sha: blob.sha };
      }),
    );

    const tree = await this.call<{ sha: string }>(`/repos/${input.repo}/git/trees`, {
      method: "POST",
      body: JSON.stringify({ base_tree: baseSha, tree: blobs }),
    });
    const commit = await this.call<{ sha: string }>(`/repos/${input.repo}/git/commits`, {
      method: "POST",
      body: JSON.stringify({ message: input.message, tree: tree.sha, parents: [baseSha] }),
    });
    await this.call(`/repos/${input.repo}/git/refs`, {
      method: "POST",
      body: JSON.stringify({ ref: `refs/heads/${input.branch}`, sha: commit.sha }),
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

  /**
   * What a human changed on top of ox's work before merging: every commit
   * after ox's own, as a patch. Capped, because it goes into a prompt.
   */
  async correctionDiff(repo: string, number: number, limit = 6000): Promise<string> {
    const commits = await this.call<{ sha: string; commit: { message: string } }[]>(`/repos/${repo}/pulls/${number}/commits?per_page=100`);
    // ox commits exactly once, first. Everything after it is someone else's.
    const theirs = commits.slice(1);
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
  async pullState(repo: string, number: number): Promise<{ state: "open" | "merged" | "closed"; commits: number }> {
    const pull = await this.call<{ state: string; merged: boolean; commits: number }>(`/repos/${repo}/pulls/${number}`);
    return {
      state: pull.merged ? "merged" : (pull.state as "open" | "closed"),
      commits: pull.commits,
    };
  }
}
