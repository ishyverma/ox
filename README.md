# errand

Message a coding agent on Telegram. It works in your repository and sends back
a pull request.

`errand` is a working name, and this is an early prototype: the pieces are
written and typecheck, but it has not yet run a task end to end against a real
repository. Don't point it at anything you care about yet.

```
you:     dply: the cron error message says "1 parts" when it should say "1 part"
errand:  Looking at cron.ts…
errand:  Fixed the pluralisation and added a test for it.
         https://github.com/ishyverma/dply/pull/7
```

You run it yourself. There is no errand service, no account and no database —
your Anthropic credentials, your GitHub token, your repositories.

## How it works

The agent loop and the sandbox it works in are Anthropic's
[Managed Agents](https://platform.claude.com/docs/en/build-with-claude). This
project is the bridge between that and Telegram: it holds your bot token, maps
each chat thread to a session, and streams what the agent does back as replies.
It owns no sandbox and no agent loop, which is why it's a few hundred lines.

Your GitHub token is never placed inside the sandbox. Pushes are routed through
Anthropic's git proxy and the pull request is opened through GitHub's MCP server
using a credential held in a vault, so code running in the container — including
code the agent wrote — cannot read it.

## What you need

- Node.js 22 or later, and pnpm
- An Anthropic account with Managed Agents access
- A Telegram bot token, from [@BotFather](https://t.me/botfather)
- A GitHub token for the repositories errand may touch

## Setting it up

```sh
pnpm install
cp .env.example .env     # then fill it in
pnpm setup               # creates the agent, environment, vault and memory stores
pnpm build && pnpm start
```

`pnpm setup` is safe to run again: it reuses anything it already made, recorded
in `errand-setup.json`. Run it after changing the prompt to push the new version
to the stored agent.

Then message your bot:

```
fix the flaky test in auth.spec.ts
dply: bump the pnpm version in CI
```

Reply to one of its messages to carry on the same task. `/repos`, `/status`,
`/cancel` and `/help` do what they say.

### Settings

| Variable | What it does | Default |
| --- | --- | --- |
| `TELEGRAM_BOT_TOKEN` | The bot you message | required |
| `TELEGRAM_OWNER_ID` | The only user errand answers | required |
| `GITHUB_TOKEN` | Clone, push, open pull requests | required |
| `ERRAND_REPOS` | Repositories it may work in | required |
| `ERRAND_DEFAULT_REPO` | Used when a task names none | the only repo, if there is one |
| `ERRAND_BUDGET` | Dollars one task may spend | `2` |
| `ERRAND_WEB` | Let the agent read the web | `false` |
| `ERRAND_STATE` | Where chat threads are remembered | `errand-state.json` |

The GitHub token wants **Contents: Read and write** and **Pull requests: Read
and write**, limited to the repositories you list. Nothing else.

## What it will and won't do

- It **never commits to your default branch** and never merges. Every change is
  a branch and a pull request you review.
- It **stops and asks** when a task is ambiguous, rather than guessing and
  producing a plausible-looking wrong patch.
- It **won't run a tool that needs approval**. Nobody is watching mid-task, so
  those are denied and it tells you instead.
- It **reads your repository's instructions first** — `CLAUDE.md`, `AGENTS.md`,
  `CONTRIBUTING.md`, `.claude/skills` — and treats them as binding.

## How it gets better

Each repository gets its own memory store that outlives the session. When a task
finishes, the agent writes down what would save time next time: how to build and
test the project, where things live, conventions it had to infer, and any
correction you gave it. The next task starts knowing them.

Corrections matter most. Say "we use pnpm, not npm" once and it is recorded as a
rule rather than acted on and forgotten. Where memory and a file in the
repository disagree, the file wins and the memory is corrected.

Memory is per-install and per-repository. Nothing is shared between users and
nothing trains a model. Credentials are never written to it.

## Things to know

- **Telegram is not a secure channel.** Task text and pull request links pass
  through it. Don't paste secrets at your bot.
- **Managed Agents is in beta.** It bills session runtime on top of tokens, and
  keeps session history — including your code — until you delete it. It isn't
  available under Zero Data Retention or a HIPAA BAA. `ERRAND_BUDGET` caps what
  one task may spend; it does not cap what a month may spend.
- **One person per install.** Messages from anyone else are ignored without a
  reply.
- **It can push to the repositories you list.** That is the entire risk surface.
  List only what you mean to.

## Development

```sh
pnpm check     # types
pnpm test      # the pure logic: config, message parsing, reply splitting
pnpm dev       # run the bridge against your .env, reloading on change
```

The agent's prompt is [`src/prompt.ts`](src/prompt.ts). It is the product;
everything else is plumbing. Improving it is a pull request.

## Licence

[Apache-2.0](LICENSE)
