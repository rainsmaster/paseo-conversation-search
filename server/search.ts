import { existsSync } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { PluginAttachmentItem } from "@getpaseo/plugin";
import { execCommand, type PluginHandlerContext } from "@getpaseo/plugin/server";
import { type Filters, type FoundCli, type FoundWorkspace, type Hit, type Message, type TalkRef, type Tool, TOOL_NAMES, TOOLS } from "../shared/rpc.ts";
import {
  aboutClaude,
  aboutCodex,
  aboutKimi,
  around,
  codexTitles,
  findMessages,
  findTalk,
  forgetOthers,
  type Match,
  matchOf,
  messagesOf,
  readClaude,
  readClaudeOutput,
  readCodex,
  readCodexOutput,
  readKimi,
  readKimiOutput,
} from "./records.ts";

export type Paseo = PluginHandlerContext["paseo"];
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
/** Messages shown before and after a match. */
const AROUND = 2;
/** Characters of each message shown around a match. */
const AROUND_LIMIT = 2_000;
/** Matches offered in the attachment picker. */
const ATTACH_LIMIT = 30;
const READERS = { claude: readClaude, codex: readCodex, kimi: readKimi };
const OUTPUT_READERS = { claude: readClaudeOutput, codex: readCodexOutput, kimi: readKimiOutput };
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
      for (const name of (await unlessGone(join(CLAUDE, folder.name), () => readdir(join(CLAUDE, folder.name)))) ?? [])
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
      for (const name of (await unlessGone(join(KIMI, folder.name), () => readdir(join(KIMI, folder.name)))) ?? []) {
        const path = join(KIMI, folder.name, name, "agents", "main", "wire.jsonl");
        if (name.startsWith("session_") && SAFE_ID.test(name) && existsSync(path)) kimi.set(name, path);
      }
  // Only a list of every tool's records tells which kept records are gone.
  if (tools.length === TOOLS.length) forgetOthers(new Set([...found.values()].flatMap((files) => [...files.values()])));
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
          folder: agent.cwd,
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

/** Errors that say only this record or folder cannot be read. Others, such as running out of file handles, fail the request. */
const UNREADABLE = new Set(["EACCES", "EPERM", "EISDIR", "ENOTDIR", "ELOOP", "EIO"]);

/**
 * Runs `work` on a record or folder at `path`. Null if it vanished meanwhile, when Codex archives or Claude Code cleans
 * up, or if it cannot be read, so one such record does not fail every search. A read error is logged.
 */
async function unlessGone<T>(path: string, work: () => Promise<T>): Promise<T | null> {
  try {
    return await work();
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code ?? "";
    if (code === "ENOENT") return null;
    if (!UNREADABLE.has(code)) throw error;
    console.error("conversation-search: skipped what it could not read", path, error);
    return null;
  }
}

/**
 * Matches in one record, newest first, up to `limit`. Prompts and replies come from memory, tool output from the file.
 * Callers ask for one more than they show, to tell whether there are more.
 */
async function hitsIn(talk: TalkRef, path: string, match: Match, output: boolean, limit: number): Promise<Hit[]> {
  const [said, ran] = await Promise.all([
    findMessages(path, match, READERS[talk.tool], limit),
    output && match.who === "all" ? findTalk(path, match, OUTPUT_READERS[talk.tool], limit) : [],
  ]);
  return [...said, ...ran]
    .sort((a, b) => b.at - a.at)
    .slice(0, limit)
    .map((hit) => ({ ...talk, ...hit }));
}

/** Whether a conversation that ran in `folder` is inside `within`. An empty `within` takes every folder. */
function inFolder(folder: string, within: string): boolean {
  const base = within.length > 1 ? within.replace(/\/+$/, "") : within;
  return !base || folder === base || folder.startsWith(base.endsWith("/") ? base : `${base}/`);
}

/** Whether the file changed since the period began, so it can hold a match. */
const recent = async (path: string, since: number) => since === 0 || (await stat(path)).mtimeMs >= since;

/** Conversations with a match, and the tools whose terminal conversations can be imported. */
export async function search(paseo: Paseo, filters: Filters) {
  if (!matchOf(filters)) return { workspaces: [], cli: [], importable: [] };
  // Right after the daemon starts this waits for its providers check, so records are read meanwhile. It never rejects.
  const importable = importableTools(paseo);
  return { ...(await conversations(paseo, filters)), importable: await importable };
}

/**
 * Conversations with a message that holds the match. Paseo agents are grouped by workspace. A record no agent owns,
 * such as one started in a terminal, is listed on its own. The agent `except` names is left out.
 */
async function conversations(paseo: Paseo, filters: Filters, except = ""): Promise<{ workspaces: FoundWorkspace[]; cli: FoundCli[] }> {
  const match = matchOf(filters);
  if (!match) return { workspaces: [], cli: [] };
  const [records, agents, current] = await Promise.all([recordsOf(filters.tools), agentTalks(paseo), currentWorkspaces(paseo)]);
  const workspaces = new Map<string, FoundWorkspace>();
  /** Records that belong to an agent, so they stay out of the CLI list. */
  const claimed = new Set<string>();
  for (const { workspaceId, agentId, sessionId, folder, title, usedAt, helper } of agents) {
    if (!sessionId || claimed.has(sessionId)) continue;
    claimed.add(sessionId);
    const tool = filters.tools.find((name) => records.get(name)?.has(sessionId));
    const path = tool && records.get(tool)?.get(sessionId);
    // A helper is a subagent. Its record is claimed to keep it out of the terminal list, but not searched.
    if (!tool || !path || helper || agentId === except || !inFolder(folder, filters.folder)) continue;
    const found = await unlessGone(path, async () => ((await recent(path, match.since)) ? hitsIn({ tool, sessionId }, path, match, filters.output, SHOWN + 1) : null));
    if (!found || found.length === 0) continue;
    const hits = found.slice(0, SHOWN);
    const more = found.length > SHOWN;
    const known = workspaces.get(workspaceId);
    const all = [...hits, ...(known?.hits ?? [])].sort((a, b) => b.at - a.at);
    const newest = !known || all[0] === hits[0];
    workspaces.set(workspaceId, {
      workspaceId,
      agentId: newest ? agentId : known.agentId,
      folder: newest ? folder : known.folder,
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
      const found = await unlessGone(path, async (): Promise<FoundCli | null> => {
        if (!(await recent(path, match.since))) return null;
        const hits = await hitsIn({ tool, sessionId }, path, match, filters.output, SHOWN + 1);
        const about = hits.length > 0 ? await aboutOf(tool, path, titles) : null;
        if (!about || !inFolder(about.folder, filters.folder)) return null;
        const usedAt = Math.max(hits[0]?.at ?? 0, (await stat(path)).mtimeMs);
        return { tool, sessionId, ...about, usedAt, hits: hits.slice(0, SHOWN), more: hits.length > SHOWN, resume: resumeOf(tool, sessionId, about.folder) };
      });
      if (found) cli.push(found);
    }
  return { workspaces: [...workspaces.values()], cli };
}

/** A match, with the title and folder of its workspace or terminal conversation. */
export interface Found {
  hit: Hit;
  title: string;
  folder: string;
}

/** Matches one by one, newest first, up to three from each workspace or terminal conversation. The agent `except` names is left out. */
export async function matchesOf(paseo: Paseo, filters: Filters, limit: number, except = ""): Promise<Found[]> {
  const { workspaces, cli } = await conversations(paseo, filters, except);
  return [
    ...workspaces.flatMap(({ hits, title, folder }) => hits.map((hit) => ({ hit, title, folder }))),
    ...cli.flatMap(({ hits, title, folder, sessionId }) => hits.map((hit) => ({ hit, title: title || folder || sessionId, folder }))),
  ]
    .sort((a, b) => b.hit.at - a.hit.at)
    .slice(0, limit);
}

/** Folder and title of a record. Null for a Codex subagent, which is part of another conversation. */
async function aboutOf(tool: Tool, path: string, titles: Map<string, string>) {
  if (tool === "claude") return aboutClaude(path);
  if (tool === "kimi") return aboutKimi(path);
  const { folder, subagent } = await aboutCodex(path);
  return subagent ? null : { folder, title: titles.get(CODEX_ID.exec(path.split("/").pop() ?? "")?.[1] ?? "") ?? "" };
}

/** Matches in the given records, newest first, up to `ALL_LIMIT`. `cut` tells that more were left out. */
export async function allHits(filters: Filters, talks: readonly TalkRef[]): Promise<{ hits: Hit[]; cut: boolean }> {
  const match = matchOf(filters);
  const records = await recordsOf(TOOLS);
  const hits: Hit[] = [];
  for (const talk of talks) {
    // Only files found by the ID the client sent are read.
    const path = records.get(talk.tool)?.get(talk.sessionId);
    if (match && path) hits.push(...((await unlessGone(path, () => hitsIn(talk, path, match, filters.output, ALL_LIMIT + 1))) ?? []));
  }
  hits.sort((a, b) => b.at - a.at);
  return { hits: hits.slice(0, ALL_LIMIT), cut: hits.length > ALL_LIMIT };
}

/** Prompts and replies of one record written before, at and after `at`, each cut to `limit` characters. */
export async function aroundOf(
  { tool, sessionId, at }: TalkRef & { at: number },
  count = AROUND,
  limit = AROUND_LIMIT,
): Promise<Record<"before" | "self" | "after", Message[]>> {
  const path = (await recordsOf([tool])).get(tool)?.get(sessionId);
  // One record is asked for, so a read error other than a vanished file is passed on as it is.
  const sayings = path
    ? await messagesOf(path, READERS[tool]).catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return null;
        throw error;
      })
    : null;
  if (!sayings) throw new Error("record-missing");
  const cut = ({ who, at, text }: Message) => ({ who, at, text: text.length > limit ? `${text.slice(0, limit)}…` : text });
  const { before, self, after } = around(sayings, at, count);
  return { before: before.map(cut), self: self.map(cut), after: after.map(cut) };
}

export const SPEAKERS = { ask: "Prompt", answer: "Reply", output: "Tool output" } as const;

/** Matching messages for Paseo's attachment picker. `text` is what the agent receives. */
export async function attachable(paseo: Paseo, query: string): Promise<{ items: PluginAttachmentItem[] }> {
  const filters: Filters = { query, tools: [...TOOLS], since: 0, who: "all", folder: "", output: false };
  const found = await matchesOf(paseo, filters, ATTACH_LIMIT);
  const records = await recordsOf(TOOLS);
  const items = await Promise.all(
    found.map(async ({ hit, title, folder }): Promise<PluginAttachmentItem | null> => {
      const path = records.get(hit.tool)?.get(hit.sessionId);
      const sayings = path ? await unlessGone(path, () => messagesOf(path, READERS[hit.tool])) : null;
      const said = sayings?.find(({ at, who }) => at === hit.at && who === hit.who);
      if (!path || !said) return null;
      return {
        id: `${hit.tool}:${hit.sessionId}:${hit.at}`,
        identifier: dayOf(hit.at),
        title,
        // The picker search gets no locale, so the subtitle leaves out the speaker label rather than show it in English.
        subtitle: hit.parts.join(""),
        url: pathToFileURL(path).href,
        text: [
          `${SPEAKERS[hit.who]} from a past ${TOOL_NAMES[hit.tool]} conversation, attached with Conversation search.`,
          `Conversation: ${title}`,
          ...(folder ? [`Folder: ${folder}`] : []),
          `Written: ${new Date(hit.at).toISOString()}`,
          "",
          said.text,
        ].join("\n"),
        resourceType: "message",
      };
    }),
  );
  return { items: items.filter((item) => item !== null) };
}

/** The day in the host's time zone, as 2026-12-07. */
function dayOf(at: number): string {
  const date = new Date(at);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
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
