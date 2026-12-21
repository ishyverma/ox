/**
 * One task, start to finish: recall, run, report, record.
 *
 * Kept apart from the Telegram plumbing so the dashboard and the tests can
 * drive a task without a chat app in the way.
 */
import type Anthropic from "@anthropic-ai/sdk";
import { runAgent, type Progress, type RunInput } from "./agent.js";
import { runClaudeCode } from "./claude-code.js";
import type { Config } from "./config.js";
import type { GitHub } from "./github.js";
import type { GitHubApp } from "./github-app.js";
import type { Episode, Episodes } from "./memory/episodes.js";
import type { MemoryStore } from "./memory/store.js";
import { usd } from "./cost.js";
import { live } from "./live.js";
import { SYSTEM_PROMPT } from "./prompt.js";

export interface Services {
  client: Anthropic;
  github: GitHub;
  episodes: Episodes;
  memories: MemoryStore;
  config: Config;
  /** ox's own GitHub App, when it has been connected from the dashboard. */
  githubApp?: GitHubApp;
  /** Called once the owner finishes Connect GitHub, so the repositories appear without a restart. */
  onGitHubConnected?: () => Promise<void>;
}

export interface Outcome {
  episodeId: string;
  /** What to tell the owner. */
  reply: string;
  prUrl?: string;
}

/** Runs a task and records everything about it. Never throws: failures are recorded too. */
export async function runTask(
  services: Services,
  repo: string,
  task: string,
  progress: Progress,
  options: {
    followUp?: Episode;
    /** The conversation this message belongs to; a new one starts when absent. */
    conversation?: Episode;
    /** A pull request the owner pointed at (a comment on it on GitHub): work on its branch. */
    pullRequest?: { number: number; url: string; branch: string };
  } = {},
): Promise<Outcome> {
  const { client, github, episodes, memories, config } = services;
  const url = config.repos[repo];
  if (!url) return { episodeId: "", reply: `I don't work in "${repo}". Try /repos.` };
  const slug = url.replace("https://github.com/", "");

  // Checked before anything is spent. Local midnight, because "today" is the
  // owner's day, not UTC's.
  const spent = episodes.spentSince(startOfToday());
  if (spent >= config.dailyBudget) {
    return {
      episodeId: "",
      reply: `I've spent ${usd(spent)} today, which is the ${usd(config.dailyBudget)} limit. Raise OX_DAILY_BUDGET, or ask again tomorrow.`,
    };
  }

  const episode = episodes.start(repo, task, "task", options.conversation?.conversationId);
  live.begin(episode.id);
  progress.started?.(episode.id);

  // What ox already knows, chosen before the model sees anything, and recorded
  // so a later verdict can credit exactly these notes and no others.
  const recalled = memories.recall(repo, task);
  memories.noteRecall(episode.id, recalled);
  const corrections = episodes.recentCorrections(repo);
  progress.note(`recalled ${recalled.length} note(s), ${corrections.length} recent correction(s)`);

  try {
    // The pull request the owner commented on comes first. Otherwise a
    // follow-up to one that is still open works on its branch and adds to it.
    // Anything else starts from the default branch.
    const earlier = options.followUp;
    const branch =
      !options.pullRequest && earlier?.prNumber !== undefined
        ? await github.openBranch(slug, earlier.prNumber).catch(() => undefined)
        : undefined;
    const followUp =
      options.pullRequest ??
      (branch && earlier?.prNumber !== undefined && earlier.prUrl ? { number: earlier.prNumber, url: earlier.prUrl, branch } : undefined);
    if (followUp) progress.note(`following up #${followUp.number} on ${followUp.branch}`);
    const ref = followUp?.branch ?? (await github.defaultBranch(slug));
    const resume = options.conversation?.sessionId;
    const input: RunInput = {
      repo,
      slug,
      ref,
      task,
      episodeId: episode.id,
      recalled,
      corrections,
      conversationId: episode.conversationId,
      ...(resume ? { resume } : {}),
      ...(followUp ? { followUp } : {}),
    };
    const said = progress.say;
    progress = { ...progress, say: async (text) => { live.stream(episode.id, "say", `${text}\n\n`); await said(text); } };
    const { result, inputTokens, outputTokens, costUsd, sessionId } =
      config.engine === "claude-code"
        ? await runClaudeCode(github, memories, input, progress, {
            slug,
            token: await github.authToken(),
            workDir: config.workDir,
            ...(config.claudeModel ? { model: config.claudeModel } : {}),
          })
        : await runAgent(client, github, memories, input, progress, SYSTEM_PROMPT);
    if (sessionId) episodes.setSession(episode.id, sessionId);
    const trace = live.end(episode.id);
    if (trace) episodes.setTrace(episode.id, trace);

    switch (result.kind) {
      case "shipped":
        episodes.finish(episode.id, {
          status: "shipped",
          summary: result.summary,
          prNumber: result.number,
          prUrl: result.url,
          inputTokens,
          outputTokens,
          costUsd,
        });
        return { episodeId: episode.id, reply: result.url, prUrl: result.url };
      case "asked":
        episodes.finish(episode.id, { status: "answered", summary: result.question, inputTokens, outputTokens, costUsd });
        return { episodeId: episode.id, reply: result.question };
      case "answered":
        episodes.finish(episode.id, { status: "answered", summary: result.summary, inputTokens, outputTokens, costUsd });
        return { episodeId: episode.id, reply: result.summary || "Done." };
      case "exhausted":
        episodes.finish(episode.id, { status: "abandoned", summary: result.summary, inputTokens, outputTokens, costUsd });
        return { episodeId: episode.id, reply: `${result.summary} Nothing was pushed.` };
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    const trace = live.end(episode.id);
    if (trace) episodes.setTrace(episode.id, trace);
    episodes.finish(episode.id, { status: "failed", error: detail });
    return { episodeId: episode.id, reply: `That didn't work: ${detail}` };
  }
}

/** How long a chat's last task stays the context for the next message. */
const CONVERSATION_MS = 60 * 60_000;

/**
 * The task a new message carries on from, if any.
 *
 * In a chat app: the one it replies to, or the chat's last if that was recent
 * or is still running. On GitHub an issue or pull request is one thread however
 * long it stays quiet, and a pull request opened from a thread belongs to it.
 */
export function carriesOn(
  episodes: Episodes,
  message: { channel: string; chat: string; replyTo?: string | undefined },
  at = Date.now(),
): Episode | undefined {
  const replied = message.replyTo ? episodes.byMessage(message.channel, message.chat, message.replyTo) : undefined;
  if (replied) return replied;
  const latest = episodes.latestInChat(message.channel, message.chat);
  if (message.channel === "github") {
    return latest ?? episodes.ofPullRequest(`https://github.com/${message.chat.replace("#", "/pull/")}`, message.channel);
  }
  if (!latest) return undefined;
  return latest.status === "running" || at - Date.parse(latest.endedAt ?? latest.startedAt) < CONVERSATION_MS ? latest : undefined;
}

/** Midnight, local time, as an ISO timestamp. */
export function startOfToday(at = new Date()): string {
  const midnight = new Date(at);
  midnight.setHours(0, 0, 0, 0);
  return midnight.toISOString();
}

/**
 * A reply to an earlier task, turned into a task of its own that carries what
 * came before. Rebuilt from the record rather than from a stored transcript, so
 * it survives a restart and costs nothing to keep: the model re-reads whatever
 * files it needs, which it would have to do anyway.
 */
export function continuation(earlier: Episode, reply: string): string {
  const said =
    earlier.status === "shipped" && earlier.prUrl
      ? `You opened ${earlier.prUrl}.${earlier.summary ? ` ${earlier.summary}` : ""}`
      : earlier.summary
        ? `You said: ${earlier.summary}`
        : earlier.error
          ? `It failed: ${earlier.error}`
          : "You had not finished.";
  const advice =
    earlier.status === "shipped"
      ? "If that pull request is still open, you are working on its branch and open_pull_request adds a commit to it, so change only what the owner asked for. If it is closed or merged, you are on the default branch: open a new one and say which pull request it follows up."
      : "If you asked a question, this is the answer: carry on with the original task.";
  // A reply to a reply carries the whole chain; keep the newest part of it.
  const request = earlier.request.length > 4000 ? `…${earlier.request.slice(-4000)}` : earlier.request;
  return `This continues an earlier task in this repository.\n\nEarlier task: ${request}\n${said}\n\nThe owner's reply: ${reply}\n\n${advice}`;
}
