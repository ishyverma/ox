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
│  │ ingress (Telegram)            │◄─┼───────────────┤              │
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

## 2. Why there is no sandbox

A coding agent that executes code needs an isolated machine: cleanup, resource
limits, concurrency, keeping secrets out of the container. That is most of the
work, and getting it subtly wrong is how a project that holds push access to
your repositories ends.

ox does not execute code. It reads a repository through the GitHub API and
proposes whole files; the commit is assembled from blobs and pushed as a branch.
No working copy, no shell, no container.

**What this costs, and it is not small: ox cannot run your tests.** Where a
sandboxed agent would run the suite and iterate until green, ox has to be right
by reading. So the prompt pushes it that way — read more before writing, prefer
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

- **Ingress** does one thing: validate the sender, parse the message, write a
  row, return. It never waits for a task.
- **A worker pool** claims queued tasks, bounded by `OX_CONCURRENCY`
  (default 2). Each worker drives one session and streams its events.
- **Commands bypass the queue** and are answered from state, so `/status` works
  while three tasks are running.

Bounding concurrency is deliberate rather than timid: every running session bills
runtime, and an unbounded pool turns a bad day into a bad invoice.

## 4. State

**SQLite, through Node's built-in `node:sqlite`.** No dependency, no server, one
file you can copy, inspect with the `sqlite3` CLI, and hand to anyone. Full-text
search comes with it: FTS5 with BM25 ranking and porter stemming, which is what
makes recall work without a vector database or an embedding call per task.

| Table | Holds |
|---|---|
| `tasks` | the request, its repo, status, session id, chat anchors |
| `events` | a durable copy of session events, for replay and audit |
| `outcomes` | what happened to the pull request — the learning signal (§5) |
| `memories` | the local mirror of each repo's distilled knowledge |

Writes go through a transaction; the queue claim is a single
`UPDATE … RETURNING` so two workers can never take the same task.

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

**Episodic — what happened.** Every task: the request, the plan, the diff, the
checks that ran, and the outcome. Append-only, never read directly by the agent.
This is the raw material.

**Semantic — what is true about this repo.** Small files in a Managed Agents
memory store, mounted into the session: build and test commands that were
actually run, where things live, conventions inferred from the code, rules the
owner gave. One store per repository, so nothing learned about one leaks into
another. This is what the agent reads.

**Procedural — what worked.** For recurring shapes ("bump a dependency", "fix a
flaky test"), the sequence that succeeded last time. Promoted from episodes only
after it has worked more than once.

### The loop that makes it improve

```
task ──► session ──► pull request ──► GitHub tells you the truth
  ▲                                           │
  │                                           ▼
memory store ◄── distiller ◄── outcome: merged clean / merged after edits
                                        / closed unmerged / reverted
```

**GitHub is the reward signal, and it is free.** Most agents never wire it up.

| Outcome | What it means | What it teaches |
|---|---|---|
| merged, no edits | it was right | promote the approach |
| merged after human edits | nearly right | **the human's edit diff is the correction** — the most valuable signal in the system |
| closed unmerged | wrong | record the shape of the mistake |
| reverted later | wrong, and expensively | strongest negative signal |

A webhook or a poll records this against the task. The distiller then runs over
recent episodes and **rewrites** the semantic store: promoting what repeated,
demoting what was contradicted, deleting what went stale.

Rewriting matters. Memory that only grows becomes noise, and an agent that
trusts a stale note is worse than one with no memory at all — it is confidently
wrong. So each memory carries provenance (which task taught it), a hit count, and
is checked against the repository's own files; where they disagree, **the file
wins and the memory is corrected.**

### Measuring it, instead of believing it

Without measurement, "better every day" is a feeling. A held-out set of past
tasks is replayed against the current prompt and memory, and the score is
recorded per run. A change that doesn't move it doesn't ship. Anthropic's own
eval tooling (`/claude-api build-eval`, then `hillclimb`) is built for exactly
this and is the intended path.

### The best thing memory can do is stop being memory

When a note has proved itself across several tasks, ox opens a pull request
adding it to the repository's own `CLAUDE.md`. The knowledge becomes reviewable,
versioned, and available to every other tool — not locked inside one agent's
private store. Memory that graduates into the repo is the end state, not a
fallback.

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

**What is not handled yet, and should be:** a crash leaves its episode marked
`running` for ever. Nothing sweeps those up on boot, so the dashboard will show
a task that is not happening. The fix is a few lines in startup — mark every
`running` episode older than the process as `failed` — and it is listed here
rather than quietly omitted.

There is also no spend cap now that sessions are gone. `MAX_TURNS` bounds a
task's length, which bounds its cost indirectly, but a dollar ceiling would be
an honest thing to add before leaving this running unattended.

## 7. If the load changed

Honest answer: it won't, because this is one person. But the design is shaped so
that it could.

- **More tasks at once** — raise `OX_CONCURRENCY`. The queue already claims
  safely; the real limit is spend, not CPU.
- **More chat surfaces** — Slack, Discord and GitHub webhooks become additional
  ingress adapters writing the same `tasks` row. Nothing downstream changes.
  This is why ingress normalises to a task instead of calling the agent.
- **Two machines** — the point at which SQLite becomes Postgres and the worker
  pool becomes worker processes. Not before.
- **Many users** — a different product. Every table would need a tenant column,
  every credential its own vault, and the single-owner check replaced by real
  authorization. Noted here to be explicit that ox is *not* that, rather than to
  imply it is one flag away.

## 8. Security boundaries

- **One owner.** Messages from any other Telegram id are dropped without a reply,
  so the bot reveals nothing to a stranger who finds it.
- **The GitHub token never enters the sandbox** (§2), and is scoped to the listed
  repositories with Contents and Pull requests write — nothing else.
- **Never the default branch, never a merge.** Review is the safety model.
- **Tool calls needing approval are denied**, not auto-allowed, because nobody is
  watching mid-task. The agent is told to ask in words instead, which reaches you.
- **Credentials are never written to memory**, which is replayed verbatim into
  every future session.
- **Telegram is not a secure channel.** Task text and PR links pass through it.

## 9. Deliberately not built

- Merging, deploying, or anything past the pull request.
- Multi-user, accounts, a dashboard, a hosted service.
- A local sandbox, for now (§2).
- Parallel agents on one task. Capy's fan-out is a different problem; ox does one
  task per session and gets concurrency from running several tasks.
- WhatsApp — either a Meta business account, review and a dedicated number, or a
  library that risks the number being banned.

## 10. Current state

Built: ingress, the bounded pool, the agent loop and its eight tools, the
GitHub client, SQLite state, memory with ranked recall, the outcome sweeper that
grades it, the dashboard, and one-owner enforcement. 30 tests.

Not yet built: promoting a proved note into the repository's own `CLAUDE.md`
(§5), the held-out eval that would turn "better every day" from a claim into a
measurement, and Slack and Discord ingress.

**No task has yet run end to end against a real repository**, which is the only
milestone that matters. Everything above is verified by tests and by a seeded
dashboard, not by a merged pull request.
