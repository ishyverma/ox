# ox

Message a coding agent on Telegram. It reads your repository, opens a pull
request, and remembers what it learned so the next task goes better.

Runs on your machine. Your Anthropic key, your GitHub token, your repositories.
No service, no account, no database but the file in this folder.

```
you:  dply: the cron error says "1 parts" when it should say "1 part"
ox:   Reading src/cron.ts…
ox:   https://github.com/you/dply/pull/41
```

`ox` is a working name, and this is an early prototype: it builds, it is
tested, and **no task has yet run end to end against a real repository.**

## What makes it interesting

Most agents have memory. Few have a way of knowing whether the memory is any
good. ox grades itself against the only honest signal available — what happens
to the pull request:

| GitHub says | ox concludes |
|---|---|
| merged, untouched | the notes it used were right — credit them |
| merged after your edits | nearly right; your commits are the correction |
| closed unmerged | wrong — blame them |

Notes that keep preceding rejections are retired. Notes that keep preceding
merges rise. The dashboard shows the whole thing, including a box where you can
type a task and see **exactly what the model would be told before it starts**,
with scores — so the ranking is something you can inspect rather than trust.

## How it works

```
Telegram ──► ox (your machine) ──► Claude (Messages API, tool use)
                │                        │
                │                        └─► GitHub REST: read, propose, open PR
                ├─ SQLite: episodes, outcomes, memories
                ├─ dashboard on localhost
                └─ sweeper: asks GitHub what happened, grades the memory
```

There is **no sandbox**. The agent reads through the GitHub API and proposes
whole-file changes; the commit is built from blobs and pushed as a branch. That
keeps ox light on your machine — one Node process and a SQLite file — and means
there is no container to secure.

The cost is real and stated everywhere it matters: **ox cannot run your tests.**
Every pull request it opens says so in its own body.

## Setting it up

You need Node 22+ (24 recommended — SQLite is built in), a Telegram bot token
from [@BotFather](https://t.me/botfather), a GitHub token, and Anthropic API
credentials.

```sh
pnpm install
cp .env.example .env     # then fill it in
pnpm build && pnpm start
```

Then open http://localhost:4319 and message your bot.

**Anthropic credentials:** `ant auth login`, or set `ANTHROPIC_API_KEY`. Note
that a Claude **Pro** subscription does not include API credits and cannot pay
for this — Max, Ultra and Team include monthly API credits you can link to a
Console organisation, or you can buy credits directly.

**GitHub token:** a fine-grained token with **Contents: Read and write** and
**Pull requests: Read and write**, limited to the repositories you list.

### Settings

| Variable | What it does | Default |
| --- | --- | --- |
| `TELEGRAM_BOT_TOKEN` | the bot you message | required |
| `TELEGRAM_OWNER_ID` | the only user ox answers | required |
| `GITHUB_TOKEN` | read repositories, open pull requests | required |
| `OX_REPOS` | repositories it may work in | required |
| `OX_DEFAULT_REPO` | used when a task names none | the only repo, if there is one |
| `OX_CONCURRENCY` | tasks at once | `2` |
| `OX_DB` | where everything it knows lives | `ox.db` |
| `OX_PORT` | dashboard, on localhost only | `4319` |
| `OX_SWEEP_MINUTES` | how often to check pull requests | `15` |

## Using it

```
the cron error says "1 parts" instead of "1 part"
dply: bump the pnpm version in CI
```

Put a repository name first when you have more than one.

`/repos` · `/status` — queue, tallies and token spend · `/memory` — what it has
learned, with each note's record · `/help`

## What it will and won't do

- **Never commits to your default branch**, never merges. Review is the safety model.
- **Stops and asks** rather than guessing. `give_up` is a tool, and the prompt
  argues for using it: a question costs you ten seconds, a wrong pull request
  costs you a review and a revert.
- **Reads your repository's own instructions first** — `CLAUDE.md`, `AGENTS.md`,
  `CONTRIBUTING.md` — and treats them as binding over anything it remembers.
- **Cannot run your tests.** It says so in every pull request.
- **Answers one person.** Messages from anyone else are ignored without a reply.

## Memory, in more detail

Six kinds of note: `command`, `layout`, `convention`, `rule`, `mistake`,
`playbook`. The model writes them itself through a `remember` tool, so every
note is attributable to the task that produced it.

Retrieval ranks by relevance (FTS5 with BM25) and by record. A rule you stated
outranks a convention ox inferred. Rules and mistakes bypass the text match
entirely and are always in scope — *"never edit this file by hand"* has to bind
the task that never thought to mention the file.

A note is **retired, never deleted**: having been wrong is worth remembering,
and a stale note that an agent still trusts is worse than no note at all.

Memory is per-install and per-repository. Nothing is shared between users,
nothing trains a model, and credentials are never written to it.

## Things to know

- **Telegram is not a secure channel.** Don't paste secrets at your bot.
- **The dashboard binds to 127.0.0.1** and has no authentication, because
  anyone on your loopback already has your laptop.
- **It can open pull requests on the repositories you list.** List only what you
  mean to.

## Development

```sh
pnpm check   # types
pnpm test    # memory ranking, the learning loop, config, queue, parsing
pnpm dev     # run against your .env, reloading on change
```

[ARCHITECTURE.md](ARCHITECTURE.md) has the design and what was deliberately left
out. The agent's prompt is [src/prompt.ts](src/prompt.ts) — that is the product;
everything else is plumbing.

## Licence

[Apache-2.0](LICENSE)
