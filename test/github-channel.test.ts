import { describe, expect, it } from "vitest";
import { GitHubChannel } from "../src/channels/github.js";

const issueUrl = "https://api.github.com/repos/me/app/issues/2";
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const comment = (id: number, body: string, minutes: number, login: string | null = "me", eyes = 0) => ({
  id, body, user: login ? { login } : null, issue_url: issueUrl, created_at: ago(minutes), updated_at: ago(minutes), reactions: { eyes },
});

/** Runs the channel for a moment against a pretend GitHub; returns what it picked up and the polls it made. */
async function run(comments: unknown[], failFirst = 0) {
  const polls: { url: string; etag: string | null; status: number }[] = [];
  const got: string[] = [];
  const fake = (async (input: string, init: RequestInit) => {
    const url = String(input);
    if (url.includes("/issues/comments?")) {
      const etag = new Headers(init.headers).get("if-none-match");
      const status = polls.length < failFirst ? 502 : etag === '"v1"' ? 304 : 200;
      polls.push({ url, etag, status });
      return new Response(status === 304 ? null : JSON.stringify(comments), { status, headers: { etag: '"v1"' } });
    }
    if (url === issueUrl) return Response.json({ number: 2, title: "T", body: "", html_url: "", state: "open" });
    return Response.json({});
  }) as typeof fetch;
  const channel = new GitHubChannel("t", { app: "https://github.com/me/app" }, async () => "me", 10, fake);
  await channel.connect();
  const stop = new AbortController();
  setTimeout(() => stop.abort(), 120);
  await channel.listen(async (message) => void got.push(message.id), stop.signal);
  return { got, polls };
}

describe("GitHub comments", () => {
  it("picks up a comment written while ox was off, once", async () => {
    expect((await run([comment(1, "/ox now fix it", 90)])).got).toEqual(["1"]);
  });

  it("doesn't redo what ox answered, even after its app was deleted", async () => {
    const { got } = await run([
      comment(1, "/ox one", 90, "me", 1),
      comment(2, "/ox two", 80),
      comment(3, "Done\n\n<!-- ox -->", 79, null),
      comment(4, "/ox three", 70),
      comment(5, "/ox from a stranger", 60, "someone"),
    ]);
    expect(got).toEqual(["4"]);
  });

  it("asks the same question with the ETag, so quiet repositories are free", async () => {
    const { polls } = await run([]);
    expect(polls.length).toBeGreaterThan(2);
    expect(new Set(polls.map((poll) => poll.url)).size).toBe(1);
    expect(polls.slice(1).every((poll) => poll.status === 304)).toBe(true);
  });

  it("loses nothing when GitHub fails for a while", async () => {
    expect((await run([comment(1, "/ox fix", 0)], 2)).got).toEqual(["1"]);
  });
});
