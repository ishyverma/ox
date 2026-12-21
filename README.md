# ox

[![check](https://github.com/ishyverma/ox/actions/workflows/check.yml/badge.svg)](https://github.com/ishyverma/ox/actions/workflows/check.yml)

[![Text a bug, get a pull request. ox-agent.vercel.app](site/brand/ox-card.jpg)](https://ox-agent.vercel.app)
A coding agent you message from Telegram, Discord, Slack or WhatsApp. It reads your repository,
opens a pull request, and remembers what it learned — and it knows whether what
it remembers is any good, because it checks what you did with the pull request.

Runs on your machine. One Node process, one SQLite file, one dependency.

```
you:  dply: the cron error says "1 parts" when it should say "1 part"
ox:   On it.
ox:   The cron error now says "1 part". https://github.com/you/dply/pull/41
```

This is an early project. Tasks sent from Telegram and from GitHub comments have
gone all the way to pull requests on a real repository, but the memory has had
few merges to learn from so far.

## See it in ten seconds

```sh
pnpm install && pnpm build
node dist/cli.js demo
```

Open http://localhost:4319. That is the real dashboard — repositories and tasks
on the left, the selected task as a conversation in the middle, its record, the
memory and the learning curve on the right — on six weeks of
**invented** history — no keys, no tokens, nothing to configure. The page says
it is demo data, and it lives in its own file that ox never uses for real work.

## What makes it interesting

Most agents have memory. Few can tell whether the memory is any good. ox grades
itself against the only honest signal there is — what happens to the pull request:

| GitHub says | ox concludes |
|---|---|
| merged, untouched | the notes it used were right — credit them |
| merged after your edits | nearly right; **your commits are the correction**, and the next task is shown them |
| closed unmerged | wrong — blame them |

From that one signal:

- **Notes rise and fall.** Recall ranks by relevance *and* by record; a note that
  preceded rejections sinks twice as fast as one that preceded merges rises.
- **Wrong notes retire.** Three rejections and nothing to show for it, and a note
  stops being recalled — kept on record, because having been wrong is worth
  remembering.
- **Your corrections teach.** When you push a fix onto ox's pull request before
  merging, that diff goes into the next task's briefing in that repository.
- **Proved notes graduate.** A note followed by three clean merges and no
  rejections can be proposed for the repository's own `CLAUDE.md` as a pull
  request. Merge it and ox drops its private copy; the file wins from then on.
- **The curve is drawn.** The dashboard plots graded work per week, so "it gets
  better over time" is something you can look at rather than take on faith.

The dashboard also has a box where you type a task and see **exactly what the
model would be told before it starts**, with the scores.

## How it works

```
Telegram ┐
Discord  ┤
Slack    ┼─► ox (your machine) ──► Claude (Messages API, tool use)
WhatsApp ┤     │                         │
terminal ┘     │                         │
               │                         └─► GitHub REST: read, propose, open PR
               ├─ SQLite: episodes, outcomes, memories (FTS5 + BM25)
               ├─ dashboard on 127.0.0.1
               └─ sweeper: asks GitHub what happened, grades the memory
```

There is **no sandbox.** Through Claude Code, ox works in its own copy of the
repository on your machine and can run its tests there. With only an API key it
reads through the GitHub API and proposes whole files, so it **cannot run your
tests**, and every pull request it opens that way says so.

[ARCHITECTURE.md](ARCHITECTURE.md) has the design, the trade-offs, and what was
deliberately left out. [`site/`](site/index.html) is the project's landing page:
plain static files, live at [ox-agent.vercel.app](https://ox-agent.vercel.app).
Every push to `main` publishes it.

## Setting it up for real

Node 22.13 or later (24 recommended: SQLite and WebSocket are built in), Claude Code
signed in or an Anthropic API key, a GitHub account, and optionally a chat app.

```sh
pnpm install && pnpm build
node dist/cli.js serve    # opens the GitHub sign-in, then your dashboard
```

That is enough to write `/ox …` in a comment on GitHub. The dashboard is on
<http://localhost:4319>, on your machine only. To message ox from a chat app,
`cp .env.example .env`, fill in that app's lines and start ox again.

**Claude:** with no `ANTHROPIC_API_KEY`, ox hands each task to the `claude` command
on this machine, signed in however you use it. It works in its own copy of the
repository and can run its tests; there is no sandbox, so those commands run on
your laptop. With `ANTHROPIC_API_KEY` set, ox calls the API itself, within
`OX_DAILY_BUDGET`, and can't run tests. `OX_ENGINE` picks one explicitly.

**GitHub:** `ox serve` opens a page where you sign in and choose repositories. It
makes a private GitHub App that is yours, so ox works as its own bot. Or use a
token instead:

**GitHub token:** fine-grained, **Contents: Read and write** and **Pull requests:
Read and write**, limited to the repositories you list. Nothing else.

**Chat apps are optional.** Telegram: a bot from
[@BotFather](https://t.me/botfather) and your user ID from @userinfobot. Discord:
a bot from the developer portal and your user ID (Developer Mode → Copy User ID).
Slack: an app with Socket Mode on, the `message.im` event and the `chat:write`,
`im:history` and `reactions:write` scopes; its bot token, an app-level token with
`connections:write`, and your member ID. Slack keeps `/` for itself, so commands
there start with `!` (`!status`). WhatsApp: Meta's Cloud API, which only delivers
to a webhook, so ox listens on `OX_WHATSAPP_PORT` for a tunnel
(`cloudflared tunnel --url http://localhost:4320`, then
`https://<tunnel>/whatsapp` in Meta's webhook form). Every delivery must carry a
valid app-secret signature; the dashboard is never exposed. `.env.example` walks
through each.

ox answers **direct messages from one user per app** and ignores everyone else
without replying. Without any of them, use the terminal.

**Replying continues a task.** Reply to anything ox sent (in Slack, reply in the
thread). If that task's pull request is still open, ox works on its branch and
pushes one more commit to it; once it is merged or closed, a reply starts a new
pull request from the default branch.

## From the terminal

```
ox task <repo> <task…>      do one task now, and print each step
ox recall <repo> <task…>    what a task would be told before it starts
ox memory [repo]            what ox has learned, with each note's record
ox stats [repo]             tasks, merge rate, spend, and the curve
ox sweep                    ask GitHub what happened to open pull requests
ox graduate <repo>          propose proved notes for the repo's CLAUDE.md
ox dashboard                the dashboard alone
ox serve                    chat bot(s), dashboard and sweeper
ox demo                     the dashboard on invented history
ox version                  which ox this is
```

In chat: send a task, with a repository name first if you have more than one.
Reply to any of ox's messages to carry on that task — answer its question, or
ask for a change to what it did. `/repos` · `/status` · `/memory` · `/graduate` · `/help`

### Settings

| Variable | What it does | Default |
| --- | --- | --- |
| `GITHUB_TOKEN` | a token to use instead of signing in with GitHub | off |
| `OX_REPOS` | repositories it may work in, on top of the ones you chose on GitHub | none |
| `OX_GITHUB_COMMENTS` | answer `/ox …` in GitHub comments; `off` stops it | `on` |
| `OX_ENGINE` | who does the work: `claude-code` or `api` | `api` with an API key, else `claude-code` |
| `OX_WORKDIR` | where the `claude-code` engine keeps its copies | `~/.ox/work` |
| `OX_CLAUDE_MODEL` | the model the `claude-code` engine asks for | its own default |
| `ANTHROPIC_API_KEY` | the key the `api` engine uses | off |
| `OX_DEFAULT_REPO` | used when a task names none | the only repo, if there is one |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_OWNER_ID` | the Telegram bot, and the one user it answers | off |
| `DISCORD_BOT_TOKEN`, `DISCORD_OWNER_ID` | the Discord bot, and the one user it answers | off |
| `SLACK_BOT_TOKEN`, `SLACK_APP_TOKEN`, `SLACK_OWNER_ID` | the Slack app over Socket Mode, and the one member it answers | off |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_OWNER` | WhatsApp Cloud API, and the one number it answers | off |
| `OX_WHATSAPP_PORT` | the WhatsApp webhook, on localhost, for a tunnel | `4320` |
| `OX_DAILY_BUDGET` | dollars a day before the `api` engine refuses new tasks | `5` |
| `OX_CONCURRENCY` | tasks at once | `2` |
| `OX_DB` | where everything it knows lives | `ox.db` |
| `OX_PORT` | the dashboard, on localhost only | `4319` |
| `OX_SWEEP_MINUTES` | how often to ask GitHub about pull requests | `15` |

## What it will and won't do

- **Never commits to your default branch**, never merges. Review is the safety model.
- **Stops and asks** rather than guessing. `give_up` is a tool, and the prompt
  argues for using it.
- **Reads your repository's own instructions first** — `CLAUDE.md`, `AGENTS.md`,
  `CONTRIBUTING.md` — and treats them as binding over anything it remembers.
- **Runs your tests only through Claude Code.** With only an API key it can't, and
  every pull request it opens that way says so.
- **Stops spending at your daily budget**, checked before a task starts, so the
  task that would cross the line never begins.
- **Answers one person per chat app**, in direct messages only.
- **Never graduates a note without asking.** `/graduate` opens a pull request;
  nothing writes to your `CLAUDE.md` on a timer.

## Things to know

- **Chat apps are not secure channels.** Don't paste secrets at your bot.
- **The dashboard binds to 127.0.0.1** with no authentication, because anyone on
  your loopback already has your laptop.
- **Costs are estimates** from published per-token prices, with cache reads and
  writes priced separately. Check them against your Console.
- **It can open pull requests on the repositories you list.** List only what you
  mean to.

## Development

```sh
pnpm check    # types
pnpm test     # memory, learning, graduation, cost, channels, dashboard, CLI
```

The agent's prompt is [src/prompt.ts](src/prompt.ts). That is the product;
everything else is plumbing.

## Licence

[Apache-2.0](LICENSE)
