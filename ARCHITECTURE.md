# ox — system design

ox runs on your own machine. You message it, it works in your repository, and it
opens a pull request. This document says how it is put together, which decisions
were deliberate, and what would have to change if the load changed.

It is written to be read by someone deciding whether the author knows what they
are doing. So it also records the things that are *not* built, and why — a design
document that only lists strengths isn't a design document.

## 1. What runs where

```
your machine                                   Anthropic
┌────────────────────────────────┐            ┌───────────────────────────┐
│  ox daemon                     │            │  agent loop               │
│  ┌──────────────────────────┐  │  events    │  ┌─────────────────────┐  │
│  │ ingress (Telegram)       │◄─┼────────────┼─►│ session             │  │
│  ├──────────────────────────┤  │            │  │  bash, read, edit   │  │
│  │ task queue (SQLite)      │  │            │  │  glob, grep, write  │  │
│  ├──────────────────────────┤  │            │  ├─────────────────────┤  │
│  │ worker pool (N tasks)    │  │            │  │ repo mount (git)    │  │
│  ├──────────────────────────┤  │            │  │ memory store mount  │  │
│  │ reconciler (on boot)     │  │            │  └─────────────────────┘  │
│  ├──────────────────────────┤  │            └───────────┬───────────────┘
│  │ memory distiller         │  │                        │ MCP + git proxy
│  └──────────────────────────┘  │                        ▼
│  ox.db                         │                   GitHub
└────────────────────────────────┘
```

**The daemon is yours; the sandbox is not.** The agent loop and the container
where `bash` and file edits run are Anthropic's
[Managed Agents](https://platform.claude.com/docs/en/build-with-claude). Your
machine runs the orchestrator: ingress, queue, workers, state, memory.

This split is the single biggest decision in the project, so §2 defends it.

## 2. Why the sandbox is not local

A coding agent needs somewhere to run commands against a checkout. Building that
yourself means isolation, cleanup, resource limits, concurrency and keeping
secrets out of the container. Managed Agents provides it, plus credential vaults
and persistent memory stores.

What that buys, concretely: **your GitHub token never enters the container.**
Pushes route through Anthropic's git proxy, which injects the token after the
request leaves the sandbox; the pull request is opened through GitHub's MCP
server with a vaulted credential. Code running in the container — including code
the agent just wrote — cannot read either. Reproducing that property locally is
real work, and getting it subtly wrong is the kind of bug that ends a project
that holds push access to your repositories.

**The fully-local alternative exists and is a real option.** Managed Agents
supports `config: {type: "self_hosted"}`: the agent loop stays with Anthropic,
but tool execution moves to a container on your machine driven by an
outbound-polling worker. The trade:

| | cloud sandbox (today) | self-hosted sandbox |
|---|---|---|
| "it runs on my laptop" | orchestrator only | orchestrator **and** tools |
| repo mounting | built in, token proxied | **not available** — `memory_store` is the only resource type; you clone and authenticate yourself |
| GitHub token exposure | never in the container | on your machine, in your container |
| setup | none | a worker process and a container image to maintain |

For a tool that demonstrates understanding, the cloud sandbox is the better
default: it is less code, and the security boundary is stronger. Moving to
self-hosted is a one-file change behind the environment abstraction, and is
worth doing if the goal becomes "no third party touches my code."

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
file you can copy, inspect with the `sqlite3` CLI, and hand to anyone.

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

The session stream is the fragile part, and the docs are explicit about how:
**SSE has no replay, and reconnecting naively deadlocks.** If the stream drops
while a tool call is waiting on a confirmation, the client never sees the
request, the session waits forever, and the task hangs until its budget runs out.

So reconnecting is: open the stream, **then** `events.list()`, dedupe by event
id, and resolve anything still pending. The reconciler does the same on boot for
every task left `running` by a crash — which is why events are mirrored locally
rather than only streamed.

Every session also carries a hard dollar cap, so the worst case is a bounded
charge and a paused session rather than a surprise.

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

Built: ingress, the agent definition, vault, per-repo memory stores, session
lifecycle, budgets, one-owner enforcement, the bounded worker pool (§3), and
safe reconnect with event consolidation (§6).

Not yet built: SQLite state (§4) — today it is a JSON file — and outcome
tracking with the distiller (§5), which is the part that makes it improve.

**No task has yet run end to end**, which is the only milestone that matters.
