/** Everything ox needs to run, read from the environment once at startup. */

export interface Config {
  /** Telegram bot token, from @BotFather. */
  telegramToken: string;
  /** The only Telegram user allowed to give ox work. */
  ownerId: number;
  /** A GitHub token that can read the repos and push branches to them. */
  githubToken: string;
  /** Repositories ox may work in, by short name. */
  repos: Record<string, string>;
  /** The repo used when a task doesn't name one. */
  defaultRepo?: string;
  /** Dollars one task may spend before the session pauses. */
  budget: number;
  /** How many tasks may run at once. Bounded because every session bills runtime. */
  concurrency: number;
  /** Whether the agent may read the web. Off unless asked for. */
  web: boolean;
  /** Where the bridge remembers which chat thread belongs to which session. */
  statePath: string;
}

export class ConfigError extends Error {
  constructor(
    message: string,
    readonly fix: string,
  ) {
    super(message);
    this.name = "ConfigError";
  }
}

/** `owner/name`, or any URL GitHub would accept, becomes a full https URL. */
export function repoUrl(input: string): string {
  const trimmed = input.trim().replace(/\.git$/, "").replace(/\/+$/, "");
  const short = trimmed.match(/^([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})$/);
  if (short) return `https://github.com/${short[1]}/${short[2]}`;
  const full = trimmed.match(/^(?:https:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})$/);
  if (full) return `https://github.com/${full[1]}/${full[2]}`;
  throw new ConfigError(`"${input}" isn't a GitHub repository.`, 'Use owner/name, such as "ishyverma/dply".');
}

/** The short name a repository is referred to by in chat: the part after the slash. */
export function repoName(url: string): string {
  return url.split("/").at(-1)!.toLowerCase();
}

/** Reads OX_REPOS: "ishyverma/dply, ishyverma/ox" or "web=me/site, api=me/api". */
export function parseRepos(raw: string): Record<string, string> {
  const repos: Record<string, string> = {};
  for (const entry of raw.split(",").map((part) => part.trim()).filter(Boolean)) {
    const named = entry.match(/^([a-z0-9-]+)\s*=\s*(.+)$/i);
    const url = repoUrl(named ? named[2]! : entry);
    repos[(named ? named[1]! : repoName(url)).toLowerCase()] = url;
  }
  return repos;
}

function required(env: NodeJS.ProcessEnv, name: string, fix: string): string {
  const value = env[name]?.trim();
  if (!value) throw new ConfigError(`${name} isn't set.`, fix);
  return value;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const telegramToken = required(env, "TELEGRAM_BOT_TOKEN", "Create a bot with @BotFather on Telegram and put its token here.");
  const ownerRaw = required(env, "TELEGRAM_OWNER_ID", "Message @userinfobot on Telegram to learn your numeric user ID.");
  const ownerId = Number(ownerRaw);
  if (!Number.isInteger(ownerId) || ownerId <= 0) {
    throw new ConfigError(`TELEGRAM_OWNER_ID "${ownerRaw}" isn't a Telegram user ID.`, "Use the number @userinfobot gives you.");
  }
  const githubToken = required(
    env,
    "GITHUB_TOKEN",
    "Create a fine-grained token with Contents: Read and write on the repositories ox may work in.",
  );
  const repos = parseRepos(required(env, "OX_REPOS", 'List the repositories ox may work in, such as "ishyverma/dply".'));
  if (Object.keys(repos).length === 0) {
    throw new ConfigError("OX_REPOS lists no repositories.", 'Give at least one, such as "ishyverma/dply".');
  }

  const defaultRaw = env.OX_DEFAULT_REPO?.trim().toLowerCase();
  if (defaultRaw !== undefined && !repos[defaultRaw]) {
    throw new ConfigError(
      `OX_DEFAULT_REPO "${defaultRaw}" isn't one of the repositories in OX_REPOS.`,
      `Use one of: ${Object.keys(repos).join(", ")}.`,
    );
  }
  // With one repository there is nothing to choose, so it is the default.
  const only = Object.keys(repos).length === 1 ? Object.keys(repos)[0] : undefined;
  const defaultRepo = defaultRaw ?? only;

  const budgetRaw = env.OX_BUDGET?.trim() ?? "2";
  const budget = Number(budgetRaw);
  if (!Number.isFinite(budget) || budget <= 0) {
    throw new ConfigError(`OX_BUDGET "${budgetRaw}" isn't an amount in dollars.`, "Use a number, such as 2.");
  }

  const concurrencyRaw = env.OX_CONCURRENCY?.trim() ?? "2";
  const concurrency = Number(concurrencyRaw);
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 10) {
    throw new ConfigError(`OX_CONCURRENCY "${concurrencyRaw}" isn't a number of tasks.`, "Use a whole number from 1 to 10.");
  }

  return {
    telegramToken,
    ownerId,
    githubToken,
    repos,
    ...(defaultRepo === undefined ? {} : { defaultRepo }),
    budget,
    concurrency,
    web: /^(1|true|yes)$/i.test(env.OX_WEB?.trim() ?? ""),
    statePath: env.OX_STATE?.trim() || "ox-state.json",
  };
}
