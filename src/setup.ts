/**
 * One-time setup: creates the environment, vault, agent and per-repository
 * memory stores, and records their IDs. Safe to run again — anything already
 * recorded is reused rather than created a second time.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { loadConfig, repoName, type Config } from "./config.js";
import { SYSTEM_PROMPT } from "./prompt.js";

/** GitHub's hosted MCP server. The vault credential is keyed to this URL. */
export const GITHUB_MCP_URL = "https://api.githubcopilot.com/mcp/";
export const MODEL = "claude-opus-5-5";
const SETUP_FILE = "errand-setup.json";

export interface Setup {
  environmentId: string;
  vaultId: string;
  agentId: string;
  agentVersion: number;
  /** Memory store per repository, keyed by its short name. */
  memory: Record<string, string>;
}

export function readSetup(path = SETUP_FILE): Setup | undefined {
  if (!existsSync(path)) return undefined;
  return JSON.parse(readFileSync(path, "utf8")) as Setup;
}

function writeSetup(setup: Setup, path = SETUP_FILE): void {
  writeFileSync(path, `${JSON.stringify(setup, null, 2)}\n`);
}

/** The agent's tools: the sandbox toolset, plus GitHub's MCP tools for opening pull requests. */
export function agentTools(web: boolean) {
  return [
    {
      type: "agent_toolset_20260401" as const,
      default_config: { enabled: true, permission_policy: { type: "auto" as const } },
      // Reading the web is off unless asked for: a coding task rarely needs it,
      // and every extra reachable host is another way for something to go wrong.
      configs: [
        { name: "web_fetch" as const, enabled: web },
        { name: "web_search" as const, enabled: web },
      ],
    },
    { type: "mcp_toolset" as const, mcp_server_name: "github" },
  ];
}

export async function ensureSetup(client: Anthropic, config: Config, path = SETUP_FILE): Promise<Setup> {
  const existing = readSetup(path);
  const say = (line: string) => console.log(`  ${line}`);

  const environmentId =
    existing?.environmentId ??
    (await (async () => {
      const environment = await client.beta.environments.create({
        name: "errand",
        config: {
          type: "cloud",
          // Package managers so the agent can install what a project needs to build.
          networking: { type: "limited", allow_package_managers: true, allow_mcp_servers: true },
        },
      });
      say(`environment ${environment.id}`);
      return environment.id;
    })());

  const vaultId =
    existing?.vaultId ??
    (await (async () => {
      const vault = await client.beta.vaults.create({ display_name: "errand" });
      // The token never enters the sandbox: Anthropic adds it to MCP calls at egress.
      await client.beta.vaults.credentials.create(vault.id, {
        display_name: "GitHub",
        auth: { type: "static_bearer", mcp_server_url: GITHUB_MCP_URL, token: config.githubToken },
      });
      say(`vault ${vault.id}`);
      return vault.id;
    })());

  let agentId: string | undefined = existing?.agentId;
  let agentVersion: number | undefined = existing?.agentVersion;
  if (agentId === undefined || agentVersion === undefined) {
    const agent = await client.beta.agents.create({
      name: "errand",
      model: MODEL,
      system: SYSTEM_PROMPT,
      mcp_servers: [{ type: "url", name: "github", url: GITHUB_MCP_URL }],
      tools: agentTools(config.web),
    });
    agentId = agent.id;
    agentVersion = agent.version;
    say(`agent ${agent.id} version ${agent.version}`);
  }

  // One memory store per repository, so what it learns about one never leaks into another.
  const memory = { ...(existing?.memory ?? {}) };
  for (const [name, url] of Object.entries(config.repos)) {
    if (memory[name]) continue;
    const store = await client.beta.memoryStores.create({
      name: `errand: ${name}`,
      description: `What errand has learned about the ${repoName(url)} repository: how to build, test and lint it, where things live, conventions inferred from the code, corrections the owner has given, and mistakes already made. Read before starting a task in this repository.`,
    });
    memory[name] = store.id;
    say(`memory store for ${name}: ${store.id}`);
  }

  const setup: Setup = { environmentId, vaultId, agentId, agentVersion, memory };
  writeSetup(setup, path);
  return setup;
}

/** Updates the stored agent when the prompt or tools change, keeping its ID. */
export async function updateAgent(client: Anthropic, config: Config, setup: Setup, path = SETUP_FILE): Promise<Setup> {
  const agent = await client.beta.agents.update(setup.agentId, {
    system: SYSTEM_PROMPT,
    tools: agentTools(config.web),
  });
  const updated = { ...setup, agentVersion: agent.version };
  writeSetup(updated, path);
  return updated;
}

async function main(): Promise<void> {
  const config = loadConfig();
  const client = new Anthropic();
  console.log("Setting up errand.");
  const existing = readSetup();
  const setup = await ensureSetup(client, config);
  if (existing?.agentId) {
    const fresh = await updateAgent(client, config, setup);
    console.log(`  agent updated to version ${fresh.agentVersion}`);
  }
  console.log(`\nReady. Repositories: ${Object.keys(config.repos).join(", ")}`);
  console.log("Start the bridge with `pnpm start`, then message your bot.");
}

// Only run when invoked directly, so the helpers above stay importable and testable.
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").at(-1)!)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
