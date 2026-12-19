/** Everything ox needs to run, read from the environment once at startup. */

export interface Config {
  /**
   * The chat front end, when there is one. Optional, because a task can come
   * from the terminal and the dashboard needs no bot at all.
   */
  telegram?: {
    /** Bot token, from @BotFather. */
    token: string;
    /** The only Telegram user allowed to give ox work. */
    ownerId: number;
  };
  /** Discord, the same way: direct messages to a bot, from one owner. */
  discord?: {
    token: string;
    /** The owner's Discord user id: a long number, from Developer Mode → Copy User ID. */
    ownerId: string;
  };
  /** A GitHub token that can read the repos and push branches to them. */
  githubToken: string;
  /** Repositories ox may work in, by short name. */
  repos: Record<string, string>;
  /** The repo used when a task doesn't name one. */
  defaultRepo?: string;
  /** How many tasks may run at once. Bounded because each one costs tokens. */
  concurrency: number;
  /** Everything ox knows: episodes, outcomes, memories. */
  dbPath: string;
  /** Where the dashboard listens, on localhost only. */
  port: number;
  /** How often to ask GitHub what happened to the pull requests ox opened. */
  sweepMinutes: number;
  /** Dollars ox may spend in a day before it refuses new tasks. */
  dailyBudget: number;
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

/**
 * Telegram is all or nothing: a bot token without an owner would answer
 * anyone who found the bot, so that combination is refused, not defaulted.
 */
function readTelegram(env: NodeJS.ProcessEnv): Config["telegram"] {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  const ownerRaw = env.TELEGRAM_OWNER_ID?.trim();
  if (!token && !ownerRaw) return undefined;
  if (!token) throw new ConfigError("TELEGRAM_OWNER_ID is set but TELEGRAM_BOT_TOKEN isn't.", "Create a bot with @BotFather and set its token, or remove both.");
  if (!ownerRaw) {
    throw new ConfigError(
      "TELEGRAM_BOT_TOKEN is set but TELEGRAM_OWNER_ID isn't, so the bot would answer anyone.",
      "Message @userinfobot on Telegram to learn your numeric user ID, and set it.",
    );
  }
  const ownerId = Number(ownerRaw);
  if (!Number.isInteger(ownerId) || ownerId <= 0) {
    throw new ConfigError(`TELEGRAM_OWNER_ID "${ownerRaw}" isn't a Telegram user ID.`, "Use the number @userinfobot gives you.");
  }
  return { token, ownerId };
}

/** Discord, all or nothing, for the same reason as Telegram. */
function readDiscord(env: NodeJS.ProcessEnv): Config["discord"] {
  const token = env.DISCORD_BOT_TOKEN?.trim();
  const ownerId = env.DISCORD_OWNER_ID?.trim();
  if (!token && !ownerId) return undefined;
  if (!token) throw new ConfigError("DISCORD_OWNER_ID is set but DISCORD_BOT_TOKEN isn't.", "Create a bot in the Discord developer portal and set its token, or remove both.");
  if (!ownerId) {
    throw new ConfigError(
      "DISCORD_BOT_TOKEN is set but DISCORD_OWNER_ID isn't, so the bot would answer anyone.",
      "In Discord, turn on Developer Mode, right-click your name, Copy User ID, and set it.",
    );
  }
  if (!/^\d{15,21}$/.test(ownerId)) {
    throw new ConfigError(`DISCORD_OWNER_ID "${ownerId}" isn't a Discord user ID.`, "It's a long number: Developer Mode → right-click your name → Copy User ID.");
  }
  return { token, ownerId };
}

/** A positive dollar amount from the environment, or the default. */
function dollars(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new ConfigError(`${name} "${raw}" isn't an amount in dollars.`, `Use a number such as 5, or leave it unset for ${fallback}.`);
  }
  return value;
}

/** A whole number from the environment, or the default, refusing anything else. */
function whole(env: NodeJS.ProcessEnv, name: string, fallback: number, min: number, max: number): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new ConfigError(`${name} "${raw}" isn't a whole number from ${min} to ${max}.`, `Use one, or leave it unset for ${fallback}.`);
  }
  return value;
}

function required(env: NodeJS.ProcessEnv, name: string, fix: string): string {
  const value = env[name]?.trim();
  if (!value) throw new ConfigError(`${name} isn't set.`, fix);
  return value;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const telegram = readTelegram(env);
  const discord = readDiscord(env);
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

  const concurrencyRaw = env.OX_CONCURRENCY?.trim() ?? "2";
  const concurrency = Number(concurrencyRaw);
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 10) {
    throw new ConfigError(`OX_CONCURRENCY "${concurrencyRaw}" isn't a number of tasks.`, "Use a whole number from 1 to 10.");
  }

  return {
    ...(telegram === undefined ? {} : { telegram }),
    ...(discord === undefined ? {} : { discord }),
    githubToken,
    repos,
    ...(defaultRepo === undefined ? {} : { defaultRepo }),
    concurrency,
    dbPath: env.OX_DB?.trim() || "ox.db",
    port: whole(env, "OX_PORT", 4319, 1024, 65535),
    sweepMinutes: whole(env, "OX_SWEEP_MINUTES", 15, 1, 1440),
    dailyBudget: dollars(env, "OX_DAILY_BUDGET", 5),
  };
}
