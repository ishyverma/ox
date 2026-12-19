/**
 * Graduation: the best thing a memory can do is stop being one.
 *
 * A note that has been followed by several clean merges, and never by a
 * rejection, is proposed for the repository's own CLAUDE.md as a pull request.
 * Once merged it is reviewable, versioned, and read by every tool that works in
 * the repository — not locked inside one agent's private store. ox then retires
 * its own copy, because the file now holds it and the file always wins.
 *
 * If the owner closes the pull request, that is an answer too: the note stays
 * with ox and is never proposed again.
 */
import { GitHubError } from "./github.js";
import type { Memory } from "./memory/store.js";
import type { Services } from "./run.js";

export const START = "<!-- ox:learned:start -->";
export const END = "<!-- ox:learned:end -->";
const FILE = "CLAUDE.md";

const HEADINGS: Record<string, string> = {
  rule: "Rules",
  mistake: "Mistakes to avoid",
  command: "Commands",
  convention: "Conventions",
  layout: "Where things live",
};

/** The section ox owns in CLAUDE.md, between markers so it can be updated without touching anything else. */
export function renderSection(notes: readonly Memory[]): string {
  const groups = new Map<string, Memory[]>();
  for (const note of notes) {
    const heading = HEADINGS[note.kind] ?? "Notes";
    groups.set(heading, [...(groups.get(heading) ?? []), note]);
  }
  const order = Object.values(HEADINGS);
  const body = [...groups.entries()]
    .sort(([a], [b]) => order.indexOf(a) - order.indexOf(b))
    .map(([heading, items]) => `### ${heading}\n\n${items.map((note) => `- **${note.subject}.** ${note.body}`).join("\n")}`)
    .join("\n\n");
  return `${START}\n## Learned while working here\n\nWritten by [ox](https://github.com/ishyverma/ox) from notes that were followed by merged pull requests and never by a rejected one. Edit freely: this file outranks ox's memory.\n\n${body}\n${END}`;
}

/**
 * Puts the section into CLAUDE.md: replaces ox's earlier section if there is
 * one, otherwise appends. Nothing outside the markers is touched.
 */
export function mergeIntoClaudeMd(existing: string | undefined, section: string): string {
  if (existing === undefined || existing.trim() === "") return `# CLAUDE.md\n\n${section}\n`;
  const start = existing.indexOf(START);
  const end = existing.indexOf(END);
  if (start !== -1 && end > start) {
    return existing.slice(0, start) + section + existing.slice(end + END.length);
  }
  return `${existing.replace(/\s*$/, "")}\n\n${section}\n`;
}

/**
 * Notes already in the section survive a new graduation: a note merged last
 * month is retired from ox's memory but must not vanish from the file.
 */
export function keptNotes(existing: string | undefined): string[] {
  if (!existing) return [];
  const start = existing.indexOf(START);
  const end = existing.indexOf(END);
  if (start === -1 || end <= start) return [];
  return existing
    .slice(start, end)
    .split("\n")
    .filter((line) => line.startsWith("- **"));
}

export interface Graduated {
  pr?: { number: number; url: string };
  notes: Memory[];
  reason?: string;
}

export async function graduate(services: Services, repo: string): Promise<Graduated> {
  const { github, episodes, memories, config } = services;
  const url = config.repos[repo];
  if (!url) return { notes: [], reason: `I don't work in "${repo}".` };
  const slug = url.replace("https://github.com/", "");

  const notes = memories.graduationCandidates(repo);
  if (notes.length === 0) {
    return { notes, reason: "Nothing has proved itself enough yet. A note needs three clean merges and no rejections." };
  }

  const base = await github.defaultBranch(slug);
  let existing: string | undefined;
  try {
    existing = await github.readFile(slug, FILE, base);
  } catch (error) {
    if (!(error instanceof GitHubError && error.status === 404)) throw error;
  }

  // Keep what graduated before; add what has proved itself since.
  const previous = keptNotes(existing);
  const fresh = renderSection(notes);
  const section = previous.length === 0 ? fresh : fresh.replace(END, `\n### Earlier\n\n${previous.join("\n")}\n${END}`);
  const content = mergeIntoClaudeMd(existing, section);

  const episode = episodes.start(repo, `Graduate ${notes.length} proved note(s) into ${FILE}`, "graduation");
  memories.noteRecall(episode.id, notes);
  try {
    const pull = await github.openPullRequest({
      repo: slug,
      branch: `ox/learned-${Date.now().toString(36)}`,
      base,
      message: `Record what ox has learned about this repository in ${FILE}`,
      title: `Add ${notes.length} learned note(s) to ${FILE}`,
      body: [
        `Each of these was followed by merged pull requests and never by a rejected one. Merging moves them out of ox's private memory and into this file, where they are reviewable and read by every tool that works here.`,
        "",
        ...notes.map((note) => `- \`${note.kind}\` **${note.subject}** — ${note.body} _(followed by ${note.helped} clean merge${note.helped === 1 ? "" : "s"})_`),
        "",
        `Close this if you would rather they stayed with ox. They will not be proposed again.`,
      ].join("\n"),
      changes: [{ path: FILE, content }],
      footer: "Opened by [ox](https://github.com/ishyverma/ox) from its own memory. Documentation only: no code changes.",
    });
    memories.markGraduated(
      notes.map((note) => note.id),
      pull.number,
    );
    episodes.finish(episode.id, { status: "shipped", prNumber: pull.number, prUrl: pull.url, summary: `${notes.length} note(s) proposed` });
    return { pr: pull, notes };
  } catch (error) {
    episodes.finish(episode.id, { status: "failed", error: error instanceof Error ? error.message : String(error) });
    throw error;
  }
}

/** What the sweeper does once a graduation pull request is decided. */
export function settleGraduation(services: Pick<Services, "memories">, episodeId: string, merged: boolean, pr: number): string[] {
  const notes = services.memories.recalledBy(episodeId);
  const done: string[] = [];
  for (const note of notes) {
    if (merged) {
      // The file holds it now, and the file always wins: ox's copy would only
      // be a second, staler version of the same thing.
      services.memories.retire(note.id, `now in CLAUDE.md (#${pr})`);
    } else {
      // The owner said no. Keep the note, and never propose it again.
      services.memories.markGraduated([note.id], -pr);
    }
    done.push(note.id);
  }
  return done;
}
