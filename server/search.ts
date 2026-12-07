import { existsSync } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { execCommand, type PluginHandlerContext } from "@getpaseo/plugin/server";
import { type Filters, type FoundCli, type FoundWorkspace, type Hit, type TalkRef, type Tool, TOOLS } from "../shared/rpc.ts";
import { aboutClaude, aboutCodex, aboutKimi, codexTitles, findTalk, type Match, matchOf, readClaude, readCodex, readKimi } from "./records.ts";

type Paseo = PluginHandlerContext["paseo"];
type Records = Map<Tool, Map<string, string>>;

// Folders the CLIs write to. This plugin only reads them.
const CLAUDE = join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude"), "projects");
const CODEX = process.env.CODEX_HOME ?? join(homedir(), ".codex");
const KIMI = join(homedir(), ".kimi-code", "sessions");
/** The daemon passes the CLI that matches its version in PASEO_CLI. Otherwise the one inside the app is used. */
const APP_CLI = "/Applications/Paseo.app/Contents/Resources/bin/paseo";
const PASEO = process.env.PASEO_CLI?.trim() || (existsSync(APP_CLI) ? APP_CLI : "paseo");
/** Below the daemon's 30 s limit for a plugin request, so the app hears why an import stopped. */
const IMPORT_TIMEOUT = 25_000;
/** How long a search waits for the daemon to finish checking providers, which it does for a while after it starts. */
const PROVIDERS_WAIT = 5_000;
/** Matches shown at first for each result. */
const SHOWN = 3;
/** Common words match thousands of messages, so "Show all" stops here. */
const ALL_LIMIT = 300;
const READERS = { claude: readClaude, codex: readCodex, kimi: readKimi };
const CODEX_ID = /^rollout-.*-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/;
/** Session IDs go into a shell command and `paseo import` arguments, so other file names are skipped. */
const SAFE_ID = /^\w[\w-]*$/;

async function folders(path: string) {
  return existsSync(path) ? (await readdir(path, { withFileTypes: true })).filter((entry) => entry.isDirectory() && !entry.name.startsWith(".")) : [];
}

/**
 * Session ID to record file, for each tool. Claude and Codex IDs are UUIDs and Kimi IDs start with `session_`,
 * so an ID never names records of two tools.
 */
async function recordsOf(tools: readonly Tool[]): Promise<Records> {
  const found: Records = new Map(tools.map((tool) => [tool, new Map()]));
  const claude = found.get("claude");
  if (claude)
    for (const folder of await folders(CLAUDE))
      for (const name of (await unlessGone(() => readdir(join(CLAUDE, folder.name)))) ?? [])
        if (name.endsWith(".jsonl") && SAFE_ID.test(name.slice(0, -".jsonl".length)))
          claude.set(name.slice(0, -".jsonl".length), join(CLAUDE, folder.name, name));
  const codex = found.get("codex");
  if (codex)
    for (const root of [join(CODEX, "sessions"), join(CODEX, "archived_sessions")]) {
      if (!existsSync(root)) continue;
      for (const name of await readdir(root, { recursive: true })) {
        const id = CODEX_ID.exec(name.split("/").pop() ?? "")?.[1];
        if (id) codex.set(id, join(root, name));
      }
    }
  const kimi = found.get("kimi");
  if (kimi)
    for (const folder of await folders(KIMI))
      for (const name of (await unlessGone(() => readdir(join(KIMI, folder.name)))) ?? []) {
        const path = join(KIMI, folder.name, name, "agents", "main", "wire.jsonl");
        if (name.startsWith("session_") && SAFE_ID.test(name) && existsSync(path)) kimi.set(name, path);
      }
  return found;
}

type Agent = Awaited<ReturnType<Paseo["agents"]["list"]>>["entries"][number]["agent"];
const sessionOf = ({ persistence }: Agent) => persistence?.nativeHandle ?? persistence?.sessionId ?? "";

/** Every agent, archived ones too. An agent that helps another agent in the same workspace is a `helper`. */
async function agentTalks(paseo: Paseo) {
  const found = [];
  let cursor: string | undefined;
  do {
    const { entries, pageInfo } = await paseo.agents.list({ filter: { includeArchived: true }, page: { limit: 200, cursor } });
    for (const { agent, project } of entries)
      if (agent.workspaceId)
        found.push({
          workspaceId: agent.workspaceId,
          agentId: agent.id,
          parentId: agent.labels["paseo.parent-agent-id"] ?? "",
          sessionId: sessionOf(agent),
          title: project?.workspaceName ?? agent.title ?? "",
          usedAt: Date.parse(agent.lastUserMessageAt ?? agent.updatedAt) || 0,
        });
    cursor = pageInfo.nextCursor ?? undefined;
  } while (cursor);
  const places = new Map(found.map(({ agentId, workspaceId }) => [agentId, workspaceId]));
  return found.map((talk) => ({ ...talk, helper: places.get(talk.parentId) === talk.workspaceId }));
}

/** Titles of the workspaces in the list. A workspace missing here is archived. */
async function currentWorkspaces(paseo: Paseo): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  let cursor: string | undefined;
  do {
    const { entries, pageInfo } = await paseo.workspaces.list({ page: { limit: 200, cursor } });
    for (const workspace of entries) found.set(workspace.id, workspace.title || workspace.name);
    cursor = pageInfo.nextCursor ?? undefined;
  } while (cursor);
  return found;
}

const home = () => (process.env.PASEO_HOME ? ["--home", process.env.PASEO_HOME] : []);

/** Tools whose Paseo provider is turned on and ready. Empty, and logged, when the daemon cannot tell. */
async function importableTools(paseo: Paseo): Promise<Tool[]> {
  try {
    let { entries } = await paseo.providers.snapshot();
    // Right after the daemon starts, providers are still being checked. waitForReady waits for every provider.
    if (entries.some(({ provider, status }) => (TOOLS as readonly string[]).includes(provider) && status === "loading")) {
      ({ entries } = await paseo.providers.waitForReady({ timeoutMs: PROVIDERS_WAIT }).catch((error) => {
        console.error("conversation-search: providers still loading, so Import is not offered this time", error);
        return paseo.providers.snapshot();
      }));
    }
    return TOOLS.filter((tool) => entries.some(({ provider, status, enabled }) => provider === tool && enabled && status === "ready"));
  } catch (error) {
    // Search still works without Import, so this does not fail the request.
    console.error("conversation-search: could not list providers", error);
    return [];
  }
}

/** Runs `work` on a record that can vanish meanwhile, when Codex archives or Claude Code cleans up. Null if it did. */
async function unlessGone<T>(work: () => Promise<T>): Promise<T | null> {
  try {
    return await work();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

async function hitsIn(tool: Tool, path: string, match: Match) {
  // Finding one more than shown tells whether there are more.
  const hits = await findTalk(path, match, READERS[tool], SHOWN + 1);
  return { hits: hits.slice(0, SHOWN), more: hits.length > SHOWN };
}

/** Whether the file changed since the period began, so it can hold a match. */
const recent = async (path: string, since: number) => since === 0 || (await stat(path)).mtimeMs >= since;

/**
 * Conversations with a message holding every term. Paseo agents are grouped by workspace.
 * A record no agent owns, such as one started in a terminal, is listed on its own.
 */
export async function search(paseo: Paseo, filters: Filters) {
  const match = matchOf(filters);
  if (!match) return { workspaces: [], cli: [], importable: [] };
  // Right after the daemon starts this waits for its providers check, so records are read meanwhile. It never rejects.
  const importable = importableTools(paseo);
  const [records, agents, current] = await Promise.all([recordsOf(filters.tools), agentTalks(paseo), currentWorkspaces(paseo)]);
  const workspaces = new Map<string, FoundWorkspace>();
  /** Records that belong to an agent, so they stay out of the CLI list. */
  const claimed = new Set<string>();
  for (const { workspaceId, agentId, sessionId, title, usedAt, helper } of agents) {
    if (!sessionId || claimed.has(sessionId)) continue;
    claimed.add(sessionId);
    const tool = filters.tools.find((name) => records.get(name)?.has(sessionId));
    const path = tool && records.get(tool)?.get(sessionId);
    // A helper is a subagent. Its record is claimed to keep it out of the terminal list, but not searched.
    if (!tool || !path || helper) continue;
    const found = await unlessGone(async () => ((await recent(path, match.since)) ? hitsIn(tool, path, match) : null));
    if (!found || found.hits.length === 0) continue;
    const { hits, more } = found;
    const known = workspaces.get(workspaceId);
    const all = [...hits, ...(known?.hits ?? [])].sort((a, b) => b.at - a.at);
    workspaces.set(workspaceId, {
      workspaceId,
      agentId: known && all[0] !== hits[0] ? known.agentId : agentId,
      title: current.get(workspaceId) || known?.title || title,
      archived: !current.has(workspaceId),
      usedAt: Math.max(usedAt, known?.usedAt ?? 0),
      hits: all.slice(0, SHOWN),
      talks: [...(known?.talks ?? []), { tool, sessionId }],
      more: more || all.length > SHOWN || (known?.more ?? false),
    });
  }
  const cli: FoundCli[] = [];
  const titles = records.has("codex") ? await codexTitles(join(CODEX, "session_index.jsonl")) : new Map<string, string>();
  for (const [tool, files] of records)
    for (const [sessionId, path] of files) {
      if (claimed.has(sessionId)) continue;
      const found = await unlessGone(async (): Promise<FoundCli | null> => {
        if (!(await recent(path, match.since))) return null;
        const { hits, more } = await hitsIn(tool, path, match);
        const about = hits.length > 0 ? await aboutOf(tool, path, titles) : null;
        if (!about) return null;
        const usedAt = Math.max(hits[0]?.at ?? 0, (await stat(path)).mtimeMs);
        return { tool, sessionId, ...about, usedAt, hits, more, resume: resumeOf(tool, sessionId, about.folder) };
      });
      if (found) cli.push(found);
    }
  return { workspaces: [...workspaces.values()], cli, importable: await importable };
}

/** Folder and title of a record. Null for a Codex subagent, which is part of another conversation. */
async function aboutOf(tool: Tool, path: string, titles: Map<string, string>) {
  if (tool === "claude") return aboutClaude(path);
  if (tool === "kimi") return aboutKimi(path);
  const { folder, subagent } = await aboutCodex(path);
  return subagent ? null : { folder, title: titles.get(CODEX_ID.exec(path.split("/").pop() ?? "")?.[1] ?? "") ?? "" };
}

/** Every match in the given records, newest first. */
export async function allHits(filters: Filters, talks: readonly TalkRef[]): Promise<{ hits: Hit[]; cut: boolean }> {
  const match = matchOf(filters);
  const records = await recordsOf(TOOLS);
  const hits: Hit[] = [];
  for (const { tool, sessionId } of talks) {
    // Only files found by the ID the client sent are read.
    const path = records.get(tool)?.get(sessionId);
    if (match && path) hits.push(...((await unlessGone(() => findTalk(path, match, READERS[tool], ALL_LIMIT + 1))) ?? []));
  }
  hits.sort((a, b) => b.at - a.at);
  return { hits: hits.slice(0, ALL_LIMIT), cut: hits.length > ALL_LIMIT };
}

/** The message of a `--json` CLI failure, which looks like `{"error":{"code","message","details"}}`. */
function cliError(stderr: string): string {
  try {
    return JSON.parse(stderr).error?.message ?? stderr;
  } catch {
    return stderr;
  }
}

const quoted = (text: string) => `'${text.replaceAll("'", "'\\''")}'`;

/** Shell command that resumes a conversation from its own folder. */
function resumeOf(tool: Tool, sessionId: string, folder: string): string {
  const command = { claude: `claude --resume ${sessionId}`, codex: `codex resume ${sessionId}`, kimi: `kimi --session ${sessionId}` }[tool];
  return folder ? `cd ${quoted(folder)} && ${command}` : command;
}

/** Imports a CLI conversation with `paseo import`, in the folder the record names. */
export async function importRecord({ tool, sessionId }: TalkRef): Promise<{ agentId: string }> {
  const path = (await recordsOf([tool])).get(tool)?.get(sessionId);
  if (!path) throw new Error("record-missing");
  const { folder } = (await aboutOf(tool, path, new Map())) ?? { folder: "" };
  if (!folder) throw new Error("folder-unknown");
  if (!existsSync(folder)) throw new Error("folder-missing");
  const { stdout } = await execCommand(PASEO, ["import", sessionId, "--provider", tool, "--cwd", folder, "--json", ...home()], {
    timeout: IMPORT_TIMEOUT,
  }).catch((error: { stderr?: string; code?: unknown; killed?: boolean }) => {
    console.error("conversation-search: paseo import failed", error);
    if (error.killed) throw new Error("import-timeout");
    if (error.code === "ENOENT") throw new Error("cli-missing");
    // Without stderr the error message is only the command line, which says nothing about the cause.
    throw new Error(cliError(error.stderr?.trim() ?? "") || "import-exited");
  });
  let agentId: unknown;
  try {
    const result = JSON.parse(stdout);
    agentId = result.id ?? result.agentId ?? result.agent?.id;
  } catch {}
  if (typeof agentId !== "string") {
    console.error("conversation-search: paseo import printed no agent ID", stdout);
    throw new Error("import-failed");
  }
  return { agentId };
}
