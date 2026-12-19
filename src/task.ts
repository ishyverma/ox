/**
 * One task: a session against one repository, its events turned into replies.
 */
import type Anthropic from "@anthropic-ai/sdk";
import type { Config } from "./config.js";
import type { Setup } from "./setup.js";

export interface Reply {
  /** What to say. */
  text: string;
  /** A question the agent is waiting on, so the caller knows to expect an answer. */
  waiting?: boolean;
}

export interface TaskTarget {
  /** Short name of the repository, as configured. */
  repo: string;
  url: string;
}

/** Where a session can get to. `waiting` means the agent asked something. */
export type Outcome = "done" | "waiting" | "stopped" | "over-budget";

export interface Progress {
  say(reply: Reply): Promise<void>;
  /** Asked when a tool call needs a decision; answering false denies it. */
  approve(name: string, input: unknown): Promise<boolean>;
}

/**
 * Creates the session for a task. The repository is mounted read-write and the
 * memory store for it is attached, so the agent starts knowing what it learned
 * last time.
 */
export async function startTask(
  client: Anthropic,
  config: Config,
  setup: Setup,
  target: TaskTarget,
  title: string,
): Promise<string> {
  const memoryStoreId = setup.memory[target.repo];
  const session = await client.beta.sessions.create({
    agent: { type: "agent", id: setup.agentId, version: setup.agentVersion },
    environment_id: setup.environmentId,
    // Holds the GitHub credential for the MCP calls that open the pull request.
    vault_ids: [setup.vaultId],
    // Lets the owner send another message while a slow tool call is still running.
    async_tools: { type: "enabled" },
    title: title.slice(0, 120),
    // Minor units as a string, so no rounding is ever applied to a spend cap.
    budget: { type: "limit", max_list_cost: { amount: String(Math.round(config.budget * 100)), currency: "USD" } },
    resources: [
      {
        type: "github_repository",
        url: target.url,
        // Never enters the container: added to pushes by Anthropic's git proxy.
        authorization_token: config.githubToken,
      },
      ...(memoryStoreId
        ? [
            {
              type: "memory_store" as const,
              memory_store_id: memoryStoreId,
              access: "read_write" as const,
              instructions: `What you have learned about ${target.repo}. Read it before starting, and add to it when you finish.`,
            },
          ]
        : []),
    ],
  });
  return session.id;
}

export async function sendMessage(client: Anthropic, sessionId: string, text: string): Promise<void> {
  await client.beta.sessions.events.send(sessionId, {
    events: [{ type: "user.message", content: [{ type: "text", text }] }],
  });
}

/**
 * Streams one turn and reports it, reconnecting when the stream ends early.
 *
 * The stream carries no replay: an event that happened while it was down is
 * never re-sent. If that event was a tool call waiting on a confirmation, the
 * agent waits for an answer the client never saw and the task hangs until its
 * budget runs out. So each connect opens the stream first, then lists what has
 * already happened, and settles anything still pending.
 */
export async function runTurn(client: Anthropic, sessionId: string, progress: Progress, attempts = 5): Promise<Outcome> {
  const seen = new Set<string>();
  for (let attempt = 0; attempt < attempts; attempt++) {
    const outcome = await followTurn(client, sessionId, progress, seen);
    if (outcome !== "stopped") return outcome;
    await new Promise<void>((done) => setTimeout(done, 500 * (attempt + 1)));
  }
  return "stopped";
}

/** One connection's worth of a turn. `seen` survives reconnects so nothing is reported twice. */
export async function followTurn(
  client: Anthropic,
  sessionId: string,
  progress: Progress,
  seen: Set<string> = new Set(),
): Promise<Outcome> {
  // Open before listing, so nothing can slip through between the two.
  const stream = await client.beta.sessions.events.stream(sessionId);
  let said = false;

  const handle = async (event: SessionEvent): Promise<Outcome | undefined> => {
    if (seen.has(event.id)) return undefined;
    seen.add(event.id);
    switch (event.type) {
      case "agent.message": {
        const text = textOf(event.content ?? []);
        if (text.trim().length > 0) {
          said = true;
          await progress.say({ text });
        }
        return undefined;
      }
      case "agent.tool_use":
      case "agent.mcp_tool_use": {
        // `auto` leaves genuinely consequential calls for a person to decide.
        if (event.evaluated_permission === "ask") {
          const allowed = await progress.approve(event.name ?? "a tool", event.input);
          await client.beta.sessions.events.send(sessionId, {
            events: [{ type: "user.tool_confirmation", tool_use_id: event.id, result: allowed ? "allow" : "deny" }],
          });
        }
        return undefined;
      }
      case "session.status_idle": {
        const why = event.stop_reason?.type;
        if (why === "requires_action") return undefined; // waiting on us; keep reading
        if (why === "budget_reached") return "over-budget";
        return said ? "done" : "waiting";
      }
      case "session.status_terminated":
        return "done";
      default:
        return undefined;
    }
  };

  // Everything that happened before this connection, including anything the
  // previous one missed. Replaying a pending confirmation is the whole point.
  const earlier = await client.beta.sessions.events.list(sessionId);
  for (const event of earlier.data) {
    const outcome = await handle(event as SessionEvent);
    if (outcome) return outcome;
  }

  for await (const event of stream) {
    const outcome = await handle(event as SessionEvent);
    if (outcome) return outcome;
  }
  // The stream ended without the turn ending: reconnect and consolidate again.
  return "stopped";
}

/** The event shape this module reads. The SDK's union carries far more than ox uses. */
type SessionEvent = {
  id: string;
  type: string;
  content?: readonly { type: string; text?: string }[];
  name?: string;
  input?: unknown;
  evaluated_permission?: string;
  stop_reason?: { type: string };
} & Record<string, unknown>;

/** Reads the text out of an event's content blocks, ignoring the rest. */
export function textOf(content: readonly { type: string; text?: string }[]): string {
  return content
    .filter((block) => block.type === "text" && typeof block.text === "string")
    .map((block) => block.text!)
    .join("");
}
