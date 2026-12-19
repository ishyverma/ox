# ox — product requirements

**Status:** the bridge and the agent are written; no task has run end to end
yet. Written 19 December 2026. `ox` is a working name.

Message it on Telegram. It works in your repository and sends back a pull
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
no accounts, no dashboard and no multi-user model. One person, their keys,
their repositories.

## 3. What ox promises

1. **One message is the whole interface.** No dashboard, no web app, no CLI
   required. You send a sentence; you get a pull request link.
2. **It never pushes to your main branch.** Every change arrives as a branch and
   a pull request. You review it like anyone else's work.
3. **It runs on your account.** Your Anthropic key, your GitHub token, your
   repositories. There is no ox service, no ox database, nothing of
   yours on anybody's server but Anthropic's and GitHub's — the two you were
   already using.
4. **It tells you what it did, in the thread.** Progress while it works, the
   diff summary when it's done, and the reason when it gives up.
5. **It gets better the more you use it.** What it learns about a repository is
   written down and reused. Corrections stick.
6. **It stops when it isn't sure.** A task it can't finish ends with a question,
   not a plausible-looking wrong patch.

## 4. How it works

```
Telegram  ──►  ox bridge  ──►  Managed Agents session
(your phone)   (your machine)      (Anthropic-hosted sandbox)
                                     │
                                     ├─ bash, file edits, tests
                                     ├─ git clone / branch / push   (your GitHub token, via a vault)
                                     └─ memory store                (what it has learned about the repo)
                                     │
Telegram  ◄──  ox bridge  ◄──────┘
(PR link)      (streams events)
```

**The bridge** is the only part this project writes: a small long-running
process that holds your Telegram bot token, maps each chat thread to a session,
forwards your messages in, and streams the agent's events back out as replies.
It is deliberately thin. It owns no agent loop, no sandbox and no repository
checkout.

**The agent and its sandbox are Anthropic's Managed Agents.** Each session gets
a container where bash, file edits and tests run. That is the single biggest
decision in this document, so §5 explains it.

**The work** is the ordinary shape: clone, branch, read, edit, run the tests,
commit, push, open the pull request, report the link.

## 5. Why Managed Agents, and what it costs

A coding agent needs a machine where it can run untrusted-ish commands against a
checkout. That is a sandbox, and building one is most of the work: isolation,
cleanup, resource limits, concurrency, secrets that don't leak into the
container. Managed Agents provides it, along with the agent loop, memory stores
and credential vaults.

**What this buys:** the project has no sandbox to secure, no agent loop to
maintain, no queue, no state files, no scheduler. The bridge is a few hundred
lines instead of a few thousand. Fewer places to get security wrong is the point,
not a nice-to-have, since the thing holds a token that can push to your repos.

**What it costs, stated plainly:**

- Managed Agents is **in beta**. The API can change under us.
- It bills **session runtime on top of tokens**. A long session costs more than
  the same tokens would through the Messages API.
- It **keeps session history until it is deleted**. That history includes your
  code.
- It is **not available under Zero Data Retention or a HIPAA BAA**. If you need
  either, this design does not fit.

**The alternative, if those terms don't suit:** host the loop yourself on the
Messages API with the SDK's tool runner, and bring your own sandbox — a
container or a `self_hosted` environment. The agent's prompt, tools and memory
design carry over unchanged; only the execution layer swaps. §9 keeps that door
open deliberately.

## 6. How it gets better with time

Three layers, cheapest first.

**1. A memory store per repository.** Managed Agents memory stores persist
across sessions. After each task the agent writes what it learned: the build and
test commands, where things live, conventions it had to infer, a mistake it
made and what the fix was. The next session starts knowing them.

**2. Corrections become durable.** When you reply "no — we use `pnpm`, not
`npm`" or "don't touch that file", the agent is instructed to record it as a
rule, not just act on it. The thing you only say once is the thing most worth
keeping.

**3. The repository's own instructions win.** If a repo has `CLAUDE.md`, an
`AGENTS.md` or a `.claude/skills` directory, that is read as authoritative and
overrides anything learned. Learned memory is a guess that proved useful;
written instructions are the rule. When they disagree, the file wins and the
memory is corrected.

**What it does not do:** fine-tune, train on your code, or share anything
learned between users. Memory is per-install and per-repository.

## 7. Open source, run on your own account

The repository ships the bridge, the agent definition, and the setup that wires
them together. A user supplies three things and nothing else:

| What | Why | Where it lives |
|---|---|---|
| Anthropic credentials | the model and the sandbox | `ant auth login`, or `ANTHROPIC_API_KEY` |
| A GitHub token | clone, push, open pull requests | a Managed Agents vault, not the container |
| A Telegram bot token | the chat front end | the bridge's own environment |

The agent's prompt and tool configuration live in `src/prompt.ts` and
`src/setup.ts`, reviewable in git like the rest of the code rather than buried in
an API call nobody can read. `pnpm setup` creates them once and updates the
stored agent in place afterwards, keeping its ID so versions stay comparable.
Improving the agent is a pull request against this repository, which is what
makes the open-source part real rather than decorative. (Defining them as
`ant apply` files instead would also work, and may be worth moving to.)

Only you can talk to your bot: the bridge answers one allow-listed Telegram
user ID and ignores everyone else.

## 8. Non-goals

- **A hosted version.** No sign-up, no server, no database, nothing to breach.
- **Other chat apps, at first.** Slack and Discord are easy additions on the
  same bridge. WhatsApp needs either a Meta business account, app review and a
  dedicated number, or a library that risks your number being banned — so it
  waits until the rest works.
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
- [x] The agent definition: prompt, toolset, permissions (`src/prompt.ts`, `src/setup.ts`)
- [x] A vault holding the GitHub token, so the container never sees it directly
- [x] The bridge: Telegram long-poll in, session events out, one allow-listed user
- [x] A dollar cap on every session, so one task can't run away
- [ ] Clone → branch → edit → test → push → PR, on one real repository
- [ ] Prove it from a phone, away from the desk. That's the whole thesis

### Phase 1 — Usable daily
- [ ] Thread per task; reply in a thread to iterate on the same session
- [ ] Progress while it works, not silence then a wall of text
- [ ] `/repos`, `/cancel`, `/status`
- [ ] Setup that a stranger can follow: one doc, three tokens, no guessing

### Phase 2 — It learns
- [ ] A memory store per repository, written after each task
- [ ] Corrections recorded as rules
- [ ] `CLAUDE.md` / `AGENTS.md` / `.claude/skills` read as authoritative
- [ ] `/forget` and a way to read back what it thinks it knows — memory you
      can't inspect is memory you can't trust

### Phase 3 — Reach
- [ ] Slack and Discord on the same bridge
- [ ] Triage from an issue link
- [ ] Scheduled work, via deployments ("every Monday, check for stale deps")
- [ ] WhatsApp, done properly

### Phase 4 — Later
- [ ] Review existing PRs, not just open new ones
- [ ] More than one repository in one task
- [ ] A Messages API execution path, for people who want no hosted sandbox

## 11. Risks

**It holds a token that can push to your repositories.** This is the whole risk
surface. Mitigations: the token lives in a vault and is substituted at egress,
never the default branch, never a merge, every change via pull request, and the
bot answers exactly one Telegram user.

**Telegram is not a secure channel.** Task text and PR links pass through it.
Don't paste secrets at your bot. Worth saying in the README rather than hoping.

**Managed Agents is beta** (§5). The API may change; the bridge should isolate
those calls so a change is one file, not a rewrite.

**Session cost is easy to misjudge.** Runtime billing plus tokens, on a long
task, is a bill people won't predict. A session budget is Phase 1, not Phase 3 —
the lesson from watching an AWS guardrail block the wrong five services while
leaving the expensive ones open is that guardrails have to match where the money
actually goes.

**An agent that is usually right is dangerous at scale.** Ten PRs a day that
each need careful review is worse than none. The product has to stay a tool that
does what you asked and stops, not one that fills your queue.

## 12. Open questions

- The name. `ox` is a placeholder.
- Does the bridge run on a laptop, a Raspberry Pi, or a small VPS? It must be
  reachable whenever you message it, which argues against a laptop.
- One session per task, or one long-lived session per repository? Sessions
  carry context, which is useful, but they also carry cost and confusion.
- Should it ever answer a question without touching code ("why does this test
  fail?"), or is read-only work a different mode?
- How much should it say while working? Silence feels broken; narration is noise.
