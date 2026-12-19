# ox — product requirements

**Status:** built and tested; no task has run end to end against a real
repository yet. Written 19 December 2026, revised the same day after the design
moved off Managed Agents — see §5. `ox` is a working name.

Message it on Telegram or Discord, or give it a task from the terminal. It works in your repository and sends back a pull
request. You run it yourself, on your own keys, and it learns how your code
works as you use it.

## 1. The problem

Most small jobs in a codebase never get done, not because they're hard but
because of what surrounds them. Bump a dependency, fix a flaky test, add the
missing null check, update the README that's been wrong for a month — each is
twenty minutes of work wrapped in twenty minutes of context switching. You have
to be at your desk, in the right repository, on the right branch, with the
build warm.

Coding agents already do this work well. What they lack is **reach**. They live
in a terminal or an IDE, which means they live where you are sitting. The jobs
that need doing occur to you somewhere else: on a walk, in a meeting, reading a
bug report on your phone at night.

ox closes that gap. The task arrives the moment you think of it, from
wherever you are, and the work happens without you.

The second problem is that a coding agent that doesn't remember is a colleague
with amnesia. It relearns your test command, your formatting, the module nobody
is allowed to touch, and the pattern you asked for last week — every single
time. An agent that works on *your* code should get better at *your* code.

## 2. Who it is for

**Primary: the developer with more small jobs than evenings.** They maintain a
few repositories, they can review a diff on their phone, and they would rather
approve a pull request than open a laptop.

**Secondary: the maintainer of an open-source project.** Issues arrive faster
than fixes. A triage message — "look at #214 and open a PR if it's simple" —
is worth a lot when it costs one sentence.

**Not for:** teams that need audit trails, approval chains or seats. ox has
no accounts, no hosted service and no multi-user model. One person, their keys,
their repositories.

## 3. What ox promises

1. **One message is the whole interface.** You send a sentence; you get a pull
   request link. The local dashboard and the terminal are there if you want
   them, never required.
2. **It never pushes to your main branch.** Every change arrives as a branch and
   a pull request. You review it like anyone else's work.
3. **It runs on your machine and your accounts.** Your Anthropic key, your
   GitHub token, your repositories, one SQLite file. There is no ox service and
   nothing of yours on anybody's server but Anthropic's and GitHub's — the two
   you were already using.
4. **It tells you what it did, in the thread.** Progress while it works, the
   diff summary when it's done, and the reason when it gives up.
5. **It gets better the more you use it.** What it learns about a repository is
   written down and reused. Corrections stick.
6. **It stops when it isn't sure.** A task it can't finish ends with a question,
   not a plausible-looking wrong patch.

## 4. How it works

```
Telegram ┐
Discord  ┼─► ox (your machine) ──► Claude, Messages API with tool use
terminal ┘     │                        │
               │                        └─► GitHub REST: read, propose, open PR
               └─ SQLite: what happened, what GitHub said, what it learned
```

One Node process on your machine. A message becomes a task; the task recalls
what ox knows about that repository, runs an agent loop whose tools read the
repository and stage whole-file changes through the GitHub API, and ends as a
pull request, a question, or an honest failure. Later, the sweeper asks GitHub
what happened to the pull request, and that answer is what the memory learns from.

[ARCHITECTURE.md](ARCHITECTURE.md) is the detailed design.

## 5. Why there is no sandbox, and what it costs

The first design ran the agent in Anthropic's Managed Agents, with a hosted
container per task. It was dropped, deliberately, for three reasons: it bills
session runtime on top of tokens, it is in beta, and a container is the heaviest
thing in the system when the goal is something that runs lightly on a laptop and
shows off its memory rather than its infrastructure.

**What replaced it:** the agent has no shell. Its tools read files, search code,
stage whole-file changes and open a pull request — all through the GitHub API.
Nothing executes on your machine or anyone else's.

**What that costs, plainly: ox cannot run your tests.** A sandboxed agent would
run the suite and iterate until it passes; ox has to be right by reading. The
prompt is written around that — read more, change less, prefer the change whose
correctness is obvious — and every pull request says what could not be verified.
This is the right trade for small jobs reviewed by a human. It would be the wrong
trade for unattended refactoring, and the honest fix then would be a sandbox, not
a cleverer prompt.

## 6. How it gets better with time

Memory is the easy half. The hard half is knowing which memories were any good,
and GitHub supplies that for free: every pull request is merged untouched, merged
after you edited it, or closed.

1. **Notes, ranked.** The model writes small notes as it works — commands,
   layout, conventions, rules you gave, mistakes it made. Recall ranks them by
   relevance and by record, and rules and mistakes always apply.
2. **Graded by outcome.** A merge credits the notes that task was handed; a
   closed pull request blames them. A note that keeps preceding rejections is
   retired.
3. **Corrections shown.** When you push a fix onto ox's pull request before
   merging, your diff is shown to the next task in that repository.
4. **Graduated.** A note followed by three clean merges and no rejections can be
   proposed for the repository's own `CLAUDE.md`. Merged, it leaves ox's memory
   and lives in the repository, where every tool reads it.
5. **Measured.** The merge rate is plotted week by week, so improvement is
   something you can see rather than something claimed.

The repository's own instructions always win over anything ox remembers.

**What it does not do:** fine-tune, train on your code, or share anything
learned between users. Memory is per-install and per-repository.

## 7. Open source, run on your own account

You clone it, set a few environment variables, and run it. A user supplies:

| What | Why |
|---|---|
| Anthropic credentials | the model. A Claude **Pro** subscription does not include API credits; Max, Ultra and Team do |
| A GitHub token | read repositories and open pull requests, scoped to the ones you list |
| A Telegram or Discord bot (optional) | the chat front end; without one, use the terminal |

`ox demo` shows the whole thing on invented data with none of the above, so
someone deciding whether to bother can see it first.

The agent's prompt and tools are TypeScript in `src/`, reviewable in git like the
rest. Improving the agent is a pull request, which is what makes the open-source
part real rather than decorative.

Only you can talk to your bot: each channel answers one owner's ID and ignores
everyone else without replying.

## 8. Non-goals

- **A hosted version.** No sign-up, no server, no database, nothing to breach.
- **WhatsApp, for now.** It needs either a Meta business account, app review and
  a dedicated number, or a library that risks your number being banned. Slack is
  a single file on the existing channel seam and simply isn't written.
- **Being a general assistant.** Email, calendar and real-world errands are a
  different product. This one touches repositories.
- **Autonomy past the pull request.** It does not merge, deploy, or push to a
  default branch. Review is the safety model and removing it removes the product.
- **Many users.** One person per install.

## 9. How we'll know it worked

| Measure | Target |
| --- | --- |
| A task sent from a phone that lands as a mergeable PR, untouched | The first one at all, then one in two |
| Time from message to PR link, for a small task | Under 10 minutes |
| Tasks abandoned with a useful question rather than a bad patch | Every task it can't do. A wrong patch presented as done is the failure that matters |
| A correction given once and never needed again | The test of §6 |
| Setup time for a new user, from clone to first PR | Under 15 minutes |

## 10. Roadmap

### Phase 0 — One task, end to end
- [x] The agent: prompt, eight tools, a loop that records every turn
- [x] GitHub over REST: read, stage, open a pull request, no working copy
- [x] Telegram and Discord, one owner each; a terminal interface
- [x] A daily spending cap, checked before a task starts
- [ ] **One real task on one real repository, merged.** Nothing else on this list
      is proven until this is.
- [ ] Prove it from a phone, away from the desk. That's the whole thesis

### Phase 1 — Usable daily
- [x] Progress while it works, not silence then a wall of text
- [x] `/repos`, `/status`, `/memory`, `/graduate`
- [ ] **Reply to continue a task.** The first design did this; the rewrite
      dropped it, and today a reply starts a fresh task with no memory of the
      conversation. A regression, recorded rather than hidden.
- [ ] A durable queue, so a task queued when ox stops isn't lost
- [ ] Setup that a stranger can follow: one doc, two tokens, no guessing

### Phase 2 — It learns
- [x] Notes written by the model, ranked by relevance and record
- [x] Pull request outcomes credit, blame and retire notes
- [x] The owner's corrections shown to the next task
- [x] Proved notes graduate into `CLAUDE.md`, with the owner's approval
- [x] The learning curve on the dashboard
- [x] A dashboard where you can see what a task would be told before it starts
- [ ] `/forget` — memory you can't remove is memory you can't trust
- [ ] Revert detection, the strongest negative signal, which the schema already
      has a place for
- [ ] A held-out eval, so a prompt change that doesn't help doesn't ship

### Phase 3 — Reach
- [ ] Triage from an issue link
- [ ] Scheduled work ("every Monday, check for stale dependencies")
- [ ] Slack; WhatsApp, done properly

### Phase 4 — Later
- [ ] Review existing pull requests, not just open new ones
- [ ] More than one repository in one task
- [ ] An optional sandbox, for people who want tests run before the pull request

## 11. Risks

**It holds a token that can open pull requests on your repositories.** That is
the whole risk surface. Mitigations: scoped to the repositories you list, never
the default branch, never a merge, and the model's tools cannot execute code, so
a prompt injection in a repository file can at worst produce a bad pull request
— which review exists to catch.

**Chat apps are not secure channels.** Task text and pull request links pass
through them. Don't paste secrets at your bot.

**It cannot run the tests** (§5). A pull request that reads as correct can still
fail CI. Every one says so; the risk is a reviewer who stops reading the footer.

**Cost is easy to misjudge.** Hence a daily cap rather than a per-task one: the
lesson from watching an AWS guardrail block the cheap services while leaving the
expensive ones open is that a guardrail has to sit where the money actually goes.

**An agent that is usually right is dangerous at scale.** Ten pull requests a day
that each need careful review is worse than none. The product has to stay a tool
that does what you asked and stops, not one that fills your queue.

**A learning signal can be gamed by the thing it grades.** If ox learned to open
only trivially mergeable pull requests, its merge rate would rise while its
usefulness fell. The curve plots merged-untouched rather than merged for this
reason, but it is a measure of the system, not of value.

## 12. Open questions

- The name. `ox` is a placeholder.
- Where does it run? It must be reachable whenever you message it, which argues
  for a small always-on machine over a laptop.
- Should a reply continue the task, or should every message stand alone? The
  first is more natural and the second is simpler; today it is the second, by
  accident rather than decision.
- Should it ever answer a question without touching code ("why does this test
  fail?"), or is read-only work a different mode?
- How much should it say while working? Silence feels broken; narration is noise.
