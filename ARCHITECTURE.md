# ox — system design

ox runs on your own machine. You message it, it works in your repository, and it
opens a pull request. This document says how it is put together, which decisions
were deliberate, and what would have to change if the load changed.

It is written to be read by someone deciding whether the author knows what they
are doing. So it also records the things that are *not* built, and why — a design
document that only lists strengths isn't a design document.

## 1. What runs where

```
your machine                                          elsewhere
┌─────────────────────────────────────┐
│  ox daemon (one Node process)       │   Messages    ┌──────────────┐
│  ┌───────────────────────────────┐  │   + tool use  │  Claude      │
│  │ ingress (4 chat apps)         │◄─┼───────────────┤              │
│  ├───────────────────────────────┤  │               └──────────────┘
│  │ task queue (bounded pool)     │  │
│  ├───────────────────────────────┤  │   REST        ┌──────────────┐
│  │ agent loop + 8 tools          │◄─┼───────────────┤  GitHub      │
│  ├───────────────────────────────┤  │               └──────────────┘
│  │ memory: recall, rank, learn   │  │
│  ├───────────────────────────────┤  │
│  │ dashboard (127.0.0.1)         │  │
│  ├───────────────────────────────┤  │
│  │ sweeper (verdicts on a timer) │  │
│  └───────────────────────────────┘  │
│  ox.db                              │
└─────────────────────────────────────┘
```

Everything runs here except the model itself. One Node process, one SQLite
file, no container, no daemon beside it, nothing to install but the project.

## 2. Two engines, and no sandbox

Two engines can do the work, and they make different trades.

**`claude-code`**, the default without an API key, hands the task to the `claude`
command in a working copy of the repository under `~/.ox/work`, one per
conversation. It can run the project's own tests and iterate until they pass.
Those commands run on your machine, as you: there is no sandbox around them, so
list only repositories whose code you would run yourself.

**`api`** calls the model directly and has no working copy. The rest of this
section is about that engine.

A coding agent that executes code needs an isolated machine: cleanup, resource
limits, concurrency, keeping secrets out of the container. That is most of the
work, and getting it subtly wrong is how a project that holds push access to
your repositories ends.

The `api` engine does not execute code. It reads a repository through the GitHub API and
proposes whole files; the commit is assembled from blobs and pushed as a branch.
No working copy, no shell, no container.

**What this costs, and it is not small: this engine cannot run your tests.** Where
the other would run the suite and iterate until green, it has to be right by
reading. So the prompt pushes it that way — read more before writing, prefer
the smallest change that can work, prefer a change whose correctness is obvious
on inspection over a clever one that would need a test run to trust. Every pull
request says in its own body what could not be verified, because the alternative
is a reviewer assuming it was.

This is the right trade for a tool meant to stay light and to be read. It is the
wrong trade for a tool meant to refactor a large codebase unattended, and if ox
ever needed that, the honest move would be a sandbox rather than a cleverer
prompt.

## 3. Concurrency

The first version awaited each task inside the Telegram poll loop. One long task
therefore blocked every later message — including `/status` and `/cancel`, the
two you most want while something is stuck. That is the defect this design
exists to fix.

- **Ingress** does one thing: parse the message, hand it to the pool, return. It
  never waits for a task.
- **A bounded pool** runs tasks, at most `OX_CONCURRENCY` at once (default 2).
  It is in memory: a queued task that hasn't started is lost if ox stops, and
  the owner can send it again. A durable queue would be the first thing to add
  for unattended use.
- **Commands bypass the pool** and are answered from the database, so `/status`
  works while tasks are running.

Bounding concurrency is deliberate rather than timid: every running task spends
tokens, and an unbounded pool turns a bad day into a bad invoice. The daily
budget (§6) is the hard stop; the pool limit is what keeps you from reaching it
by lunchtime.

## 4. State

**SQLite, through Node's built-in `node:sqlite`.** No dependency, no server, one
file you can copy, inspect with the `sqlite3` CLI, and hand to anyone. Full-text
search comes with it: FTS5 with BM25 ranking and porter stemming, which is what
makes recall work without a vector database or an embedding call per task.

| Table | Holds |
|---|---|
| `episodes` | every task and graduation: request, status, pull request, tokens, cost |
| `outcomes` | what GitHub said about the pull request, and the human's correction diff |
| `memories` | one fact per row, with its record, provenance and graduation state |
| `memories_fts` | the FTS5 index over memories, kept in step by SQL triggers |
| `recalls` | which notes each task was handed, so its outcome credits only those |

Multi-row writes go through a transaction. The index is maintained by triggers
rather than application code, so it can't drift when another write path is
added. Schema changes are numbered migrations (§6).

**Why not Postgres.** Because this is one person on one machine. Postgres buys
concurrent writers across processes, `LISTEN/NOTIFY`, and network access — none
of which a local daemon needs. Choosing it here would be résumé-driven design,
and reviewers notice. The migration is a day's work and the schema is written to
survive it: no SQLite-specific types, no `AUTOINCREMENT`, timestamps as ISO-8601
text. **The trigger to switch** is the first time two machines need the same
state — a laptop and a VPS, say — not a row count.

## 5. The memory layer

"Gets better over time" is the requirement most agent projects claim and few
implement, because memory is the easy half. The hard half is the signal that
says which memories were any good.

### Three tiers

**Episodic — what happened.** Every task: the request, its outcome, the pull
request, what it cost, and — when the owner edited before merging — their diff.
The agent never reads episodes directly; they are what everything else is graded
from.

**Semantic — what is true about this repo.** One row per fact: commands, where
things live, conventions inferred from the code, rules the owner gave, mistakes.
The model writes them itself through a `remember` tool, so every note carries the
task that produced it. Scoped per repository, so nothing learned about one leaks
into another. This is what the agent is shown.

**Procedural — what worked.** `playbook` notes, for recurring shapes of task.
They are written by the model like any other note and ranked the same way; there
is no separate step that promotes them from episodes. They never graduate into
`CLAUDE.md`, because they are procedure for ox rather than policy for the repo.

### The loop that makes it improve

```
recall ──► task ──► pull request ──► GitHub tells you the truth
  ▲                                          │
  │                                          ▼
memories ◄── sweeper: credit / blame / retire ◄── merged clean
  ▲          corrections shown next time   ◄── merged after edits
  │                                        ◄── closed
  └── graduate into CLAUDE.md when proved
```

**GitHub is the reward signal, and it is free.** Most agents never wire it up.

| Outcome | What it means | What it teaches |
|---|---|---|
| merged, no edits | it was right | promote the approach |
| merged after human edits | nearly right | **the human's edit diff is the correction** — the most valuable signal in the system |
| closed unmerged | wrong | blame every note the task was handed |

Every commit ox makes ends in a `Pushed-by: ox` trailer, so a merged pull request
with any commit lacking it means a human pushed on top. (ox can add commits of its
own: a reply about an open pull request pushes to that pull request's branch.) `merged after edits` deliberately counts neither way: it
was useful enough to merge and wrong enough to need fixing, and scoring it either
way would teach a lie. A revert after merging would be the strongest negative
signal of all; the schema has a verdict for it, but nothing detects reverts yet.

The sweeper polls GitHub every `OX_SWEEP_MINUTES`, records each verdict against
its task, credits or blames exactly the notes that task was handed, and retires a
note blamed three times with nothing to show for it.

Retiring matters. Memory that only grows becomes noise, and an agent that trusts
a stale note is worse than one with no memory at all — it is confidently wrong.
So each memory carries provenance (which task taught it) and a record, loses
ground the longer it goes untouched, and is labelled in the briefing as ox's own
earlier note rather than an instruction: where it disagrees with the repository's
files, **the file wins** and the model is told to correct the note.

### Corrections are shown, not summarised

When a pull request merges with commits on top of ox's, those commits are the
owner correcting it. The sweeper fetches their patches and stores them, and the
next task in that repository is shown the three most recent, with an instruction
to turn any lesson that generalises into a `mistake` or `rule` note.

No extra model call summarises them. The cheapest way to learn from a
correction is to be shown it, by the model that has to act on it.

### Measuring it, instead of believing it

Without measurement, "better every day" is a feeling. Two measurements exist.

**The curve.** Graded work per week — merged untouched, merged after edits,
closed — and the share merged untouched, drawn on the dashboard and printed by
`ox stats`. It is a measurement of the system in production: honest, but
confounded, because the tasks change from week to week.

**What it does not yet have** is the controlled version: a held-out set of past
tasks replayed against the current prompt and memory, scored per run, so that a
change which doesn't move the score doesn't ship. That costs real money per run
and needs a set of graded tasks to replay, which only accumulates with use.
Anthropic's eval tooling (`/claude-api build-eval`, then `hillclimb`) is the
intended path once there is enough history.

### The best thing memory can do is stop being memory

A note followed by three clean merges and no rejections can graduate: `/graduate`
opens a pull request adding it to the repository's own `CLAUDE.md`. The knowledge
becomes reviewable, versioned, and available to every other tool — not locked
inside one agent's private store.

ox owns a section of that file between two HTML comment markers and touches
nothing outside them. Merging retires ox's own copy, because the file now holds
it and the file always wins. Closing the pull request is an answer too: the note
stays with ox and is never proposed again. Neither outcome credits or blames the
note — graduation is a decision about where knowledge lives, not a grade on
whether it was right — and graduations are excluded from the success rate,
because counting ox grading itself would flatter every number.

It is never automatic. Opening pull requests against someone's documentation on
a timer is a thing an agent should be asked to do, not decide to do.

## 6. Failure and recovery

Dropping sessions removed a whole class of failure with them: there is no
long-lived stream to drop, no confirmation to lose, nothing to reconnect to.
What is left is ordinary.

- **A tool that throws** returns its error to the model as a tool result rather
  than ending the run. A failed call is information the model can act on — a
  missing file usually means it guessed the path, and it should try again.
- **A model turn that fails** ends the task, and the episode is written with
  `status = failed` and the error. A task that vanished from the record teaches
  nothing, so nothing is allowed to vanish.
- **A task that will not converge** is bounded by `MAX_TURNS`. It ends as
  `abandoned` with nothing pushed, which is the right failure: a half-change
  pushed to look productive is worse than no change.
- **Nothing is pushed until the end.** Changes are staged in memory and become a
  branch in one step, so a crash mid-task leaves no branch, no partial commit
  and nothing to clean up in the repository.

- **A crash mid-task** leaves its episode `running`. At startup nothing can
  genuinely be running, so every such episode is marked failed with the reason.
- **Spending** is capped per day (`OX_DAILY_BUDGET`). Each turn is priced as it
  happens — input, output, cache writes and cache reads at their own rates — and
  the cap is checked before a task starts, so the task that would cross it never
  begins. An unknown model is priced as the most expensive known one, so the cap
  errs towards stopping early.
- **The database** is migrated forward by numbered migrations, each in a
  transaction. A file written by a newer ox is refused rather than opened: an
  older build writing into a newer schema is how you corrupt the one file that
  holds everything ox has learned.

## 7. If the load changed

Honest answer: it won't, because this is one person. But the design is shaped so
that it could.

- **More tasks at once** — raise `OX_CONCURRENCY`. The queue already claims
  safely; the real limit is spend, not CPU.
- **More chat surfaces** — each is a `Channel`: connect, listen, send, show
  busy. Telegram, Discord, Slack and WhatsApp exist, each one file, with nothing
  downstream changing. GitHub comments are a fifth. Owner filtering lives inside each
  channel, because "who is the owner" is answered in each platform's own ids.
- **Two machines** — the point at which SQLite becomes Postgres and the worker
  pool becomes worker processes. Not before.
- **Many users** — a different product. Every table would need a tenant column,
  every credential its own vault, and the single-owner check replaced by real
  authorization. Noted here to be explicit that ox is *not* that, rather than to
  imply it is one flag away.

## 8. Security boundaries

- **One owner per channel.** A message from anyone else is dropped without a
  reply, so the bot reveals nothing to a stranger who finds it. A bot token with
  no owner ID is refused at startup rather than allowed to answer everyone.
- **Slack over Socket Mode, WhatsApp behind a signature.** Slack connects out
  from ox, so nothing listens for it. WhatsApp can only deliver to a webhook, so
  it gets its own loopback port for a tunnel, apart from the dashboard, and any
  delivery without a valid `X-Hub-Signature-256` from the app secret is refused
  before its body is read.
- **Discord sees as little as possible.** The `DIRECT_MESSAGES` intent only: no
  server messages, no privileged content intent. Replies set an empty
  `allowed_mentions`, so the model's text can never ping anyone.
- **The GitHub token stays on this machine** and is scoped to the listed
  repositories with Contents and Pull requests write. There is no sandbox for it
  to leak into, and the model never sees it: tools call GitHub, the model only
  sees their results.
- **Never the default branch, never a merge.** Review is the safety model.
- **The `api` engine cannot run anything.** Its tools read, stage and propose; none
  executes code. A prompt injection in a repository file can at worst produce a
  bad pull request, which review exists to catch.
- **The `claude-code` engine can.** It runs commands on your machine with no
  sandbox, so a malicious repository is a real risk there, not just a bad pull
  request. Use it only on code you trust.
- **The dashboard answers only to localhost.** It binds to 127.0.0.1 and also
  checks the `Host` header, so a web page that points its own domain at your
  machine can't read it.
- **Credentials are never written to memory**, which is replayed verbatim into
  every future task.
- **Chat is not a secure channel.** Task text and PR links pass through it.

## 9. Deliberately not built

- Merging, deploying, or anything past the pull request.
- Multi-user, accounts, a hosted service. The dashboard is local and read-only.
- A sandbox (§2).
- Automatic graduation (§5).
- Parallel agents on one task. Capy's fan-out is a different problem; ox runs one
  agent per task and gets concurrency from running several tasks.
- WhatsApp through an unofficial library. That risks the number being banned;
  ox uses Meta's Cloud API, which needs a Meta business app and a number for it.

## 10. Current state

Built: Telegram, Discord, Slack and WhatsApp channels and a terminal interface; the bounded pool;
the agent loop and its eight tools; the GitHub client; SQLite with forward
migrations; ranked recall; the sweeper that grades pull requests and retires
wrong notes; corrections shown to the next task; graduation into `CLAUDE.md`;
the learning curve; per-token cost and a daily cap; the dashboard, and a demo of
it that needs no credentials; replies that continue a task, and that update the
task's pull request while it is still open; the `claude-code` engine; signing in
with GitHub; and `/ox` comments, with one conversation per pull request.

Not yet built: the held-out eval (§5), revert detection, and a queue that
survives a restart.

Tasks have run end to end, from a Telegram message and from a GitHub comment to a
pull request on a real repository. What is still unproven is the learning: it
needs many graded pull requests, and there have been few.
