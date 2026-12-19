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
 * Streams one turn and reports it. Returns when the agent stops, either because
 * it finished, because it needs an answer, or because it hit the budget.
 *
 * The stream can end before the turn does, so the caller reconnects until this
 * returns something other than `stopped`.
 */
export async function followTurn(client: Anthropic, sessionId: string, progress: Progress): Promise<Outcome> {
  const stream = await client.beta.sessions.events.stream(sessionId);
  let said = false;

  for await (const event of stream) {
    switch (event.type) {
      case "agent.message": {
        const text = textOf(event.content);
        if (text.trim().length > 0) {
          said = true;
          await progress.say({ text });
        }
        break;
      }
      case "agent.tool_use":
      case "agent.mcp_tool_use": {
        // `auto` leaves genuinely consequential calls for a person to decide.
        if (event.evaluated_permission === "ask") {
          const allowed = await progress.approve(event.name, event.input);
          await client.beta.sessions.events.send(sessionId, {
            events: [{ type: "user.tool_confirmation", tool_use_id: event.id, result: allowed ? "allow" : "deny" }],
          });
        }
        break;
      }
      case "session.status_idle": {
        if (event.stop_reason.type === "requires_action") break; // waiting on us; keep reading
        if (event.stop_reason.type === "budget_reached") return "over-budget";
        return said ? "done" : "waiting";
      }
      case "session.status_terminated":
        return "done";
      default:
        break;
    }
  }
  // The stream ended without the turn ending: the caller reconnects.
  return "stopped";
}

/** Reads the text out of an event's content blocks, ignoring the rest. */
export function textOf(content: readonly { type: string; text?: string }[]): string {
  return content
    .filter((block) => block.type === "text" && typeof block.text === "string")
    .map((block) => block.text!)
    .join("");
}
