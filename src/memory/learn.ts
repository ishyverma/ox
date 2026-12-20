/**
 * The loop that makes ox improve.
 *
 * Memory alone is not learning. Learning needs a signal that says which notes
 * were any good, and GitHub provides one for free: a pull request is merged,
 * merged after edits, or closed. Most agents never read that grade.
 *
 *   merged, untouched   → the notes it used were right     → credit them
 *   merged after edits  → nearly right; the human's commits are the correction
 *   closed unmerged     → wrong                            → blame them
 *
 * A note that keeps preceding failures is retired. Memory that only grows
 * becomes noise, and an agent trusting a stale note is confidently wrong,
 * which is worse than one with no memory at all.
 */
import type { GitHub } from "../github.js";
import { settleGraduation } from "../graduate.js";
import type { Episodes, Verdict } from "./episodes.js";
import type { MemoryStore } from "./store.js";

/** Blamed this many times, with nothing to show for it, and a note is retired. */
export const RETIRE_AFTER = 3;

export interface Swept {
  checked: number;
  settled: { episodeId: string; verdict: Verdict }[];
  retired: string[];
}

/** Reads the verdict from the pull request's state and how many commits on it a human made. */
export function verdictOf(state: "open" | "merged" | "closed", theirs: number): Verdict {
  if (state === "open") return "open";
  if (state === "closed") return "closed";
  // Any commit by a human before the merge means it was nearly right rather
  // than right. ox's own follow-ups are marked, and don't count.
  return theirs > 0 ? "merged_edited" : "merged_clean";
}

export const helpedBy = (verdict: Verdict): boolean | undefined => {
  if (verdict === "merged_clean") return true;
  if (verdict === "closed" || verdict === "reverted") return false;
  // merged_edited is deliberately neither: it was useful enough to merge, and
  // wrong enough to need fixing. Counting it either way would teach a lie.
  return undefined;
};

/**
 * Checks every shipped pull request whose fate is unknown, credits or blames
 * the notes those tasks used, and retires the ones that keep being wrong.
 */
export async function sweep(github: GitHub, episodes: Episodes, memories: MemoryStore, repos: Record<string, string>): Promise<Swept> {
  const swept: Swept = { checked: 0, settled: [], retired: [] };

  for (const episode of episodes.awaitingVerdict()) {
    const full = repos[episode.repo];
    if (!full || episode.prNumber === undefined) continue;
    const slug = full.replace("https://github.com/", "");
    swept.checked += 1;

    let verdict: Verdict;
    try {
      const state = await github.pullState(slug, episode.prNumber);
      verdict = verdictOf(state.state, state.theirs);
    } catch {
      // A pull request we cannot read tells us nothing; try again next sweep.
      continue;
    }

    // The human's edits are the correction, and the most valuable thing in the
    // database. Failing to fetch them still records the verdict.
    let humanDiff: string | undefined;
    if (verdict === "merged_edited") {
      humanDiff = await github.correctionDiff(slug, episode.prNumber).catch(() => undefined);
    }
    episodes.recordVerdict(episode.id, verdict, humanDiff);
    if (verdict === "open") continue;
    swept.settled.push({ episodeId: episode.id, verdict });

    // A graduation is ox proposing its own notes, not a task: it neither
    // credits nor blames them, it moves them into the repository or keeps them.
    if (episode.kind === "graduation") {
      settleGraduation({ memories }, episode.id, verdict === "merged_clean" || verdict === "merged_edited", episode.prNumber);
      continue;
    }

    const helped = helpedBy(verdict);
    if (helped !== undefined) memories.settle(episode.id, helped);
  }

  // Retire what keeps being wrong. Retiring, not deleting: the record of
  // having been wrong is itself worth keeping.
  for (const memory of memories.list()) {
    if (memory.hurt >= RETIRE_AFTER && memory.hurt > memory.helped) {
      memories.retire(memory.id, `followed by ${memory.hurt} rejected pull request(s)`);
      swept.retired.push(memory.id);
    }
  }
  return swept;
}
