/**
 * One task, start to finish: recall, run, report, record.
 *
 * Kept apart from the Telegram plumbing so the dashboard and the tests can
 * drive a task without a chat app in the way.
 */
import type Anthropic from "@anthropic-ai/sdk";
import { runAgent, type Progress } from "./agent.js";
import type { Config } from "./config.js";
import type { GitHub } from "./github.js";
import type { Episodes } from "./memory/episodes.js";
import type { MemoryStore } from "./memory/store.js";
import { usd } from "./cost.js";
import { SYSTEM_PROMPT } from "./prompt.js";

export interface Services {
  client: Anthropic;
  github: GitHub;
  episodes: Episodes;
  memories: MemoryStore;
  config: Config;
}

export interface Outcome {
  episodeId: string;
  /** What to tell the owner. */
  reply: string;
  prUrl?: string;
}

/** Runs a task and records everything about it. Never throws: failures are recorded too. */
export async function runTask(services: Services, repo: string, task: string, progress: Progress): Promise<Outcome> {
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

  const episode = episodes.start(repo, task);

  // What ox already knows, chosen before the model sees anything, and recorded
  // so a later verdict can credit exactly these notes and no others.
  const recalled = memories.recall(repo, task);
  memories.noteRecall(episode.id, recalled);
  const corrections = episodes.recentCorrections(repo);
  progress.note(`recalled ${recalled.length} note(s), ${corrections.length} recent correction(s)`);

  try {
    const ref = await github.defaultBranch(slug);
    const { result, inputTokens, outputTokens, costUsd } = await runAgent(
      client,
      github,
      memories,
      { repo, ref, task, episodeId: episode.id, recalled, corrections },
      progress,
      SYSTEM_PROMPT,
    );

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
    episodes.finish(episode.id, { status: "failed", error: detail });
    return { episodeId: episode.id, reply: `That didn't work: ${detail}` };
  }
}

/** Midnight, local time, as an ISO timestamp. */
export function startOfToday(at = new Date()): string {
  const midnight = new Date(at);
  midnight.setHours(0, 0, 0, 0);
  return midnight.toISOString();
}
