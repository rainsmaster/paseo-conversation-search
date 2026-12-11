import { type FileHandle, open, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Filters, Hit, Who } from "../shared/rpc.ts";

// Reads the JSON Lines records that Claude Code 2.1.296 to 2.1.337, Codex 0.119 to 0.170 and Kimi Code CLI 2.8 write.
// Only this file knows those formats.

interface Block {
  type: string;
  text?: string;
  /** A Claude tool result. */
  content?: string | Block[];
}

/** A message a person sent, an answer the agent wrote, or what a tool gave back. */
export interface Saying {
  who: Who;
  at: number;
  text: string;
}

/** A match in one record. */
export type Excerpt = Pick<Hit, "who" | "at" | "parts">;

/** Reads one record line. Returns null for every other kind of line. */
export type Reader = (line: Buffer) => Saying | null;

/** What a search looks for, prepared once per request. */
export interface Match {
  /** Lower-case words and phrases. A message holds at least one of each group. */
  groups: string[][];
  /** A message holding any of these is left out. */
  not: string[];
  /** Finds every term of the groups, to start an excerpt at the first one and mark them. */
  marks: RegExp;
  who: Filters["who"];
  since: number;
}

const CHUNK = 4 * 1024 * 1024;
const NEWLINE = 10;
const EXCERPT_LIMIT = 300;
/** Chunks read from the end to find a Claude record's title, about 8 MB. */
const TITLE_CHUNKS = 2;

/**
 * Splits a query into lower-case words and "quoted phrases". An unquoted upper-case OR after a term joins the next
 * term to it, so either matches. A term after one "-" leaves out messages that hold it, and "--force" stays a word.
 * Null when nothing is left to find.
 */
export function matchOf({ query, who, since }: Pick<Filters, "query" | "who" | "since">): Match | null {
  const groups: string[][] = [];
  const not: string[] = [];
  let last: "none" | "term" | "not" = "none";
  let either = false;
  for (const [, minus, phrase, word] of query.matchAll(/(-(?=[^\s-]))?(?:"([^"]*)"?|(\S+))/g)) {
    // An OR after a left-out term has nothing to join, so the terms around it are all needed.
    if (word === "OR" && !minus && last !== "none") {
      either = last === "term";
      continue;
    }
    const term = (phrase ?? word ?? "").replace(/\s+/g, " ").trim().toLowerCase();
    if (!term) continue;
    if (minus) not.push(term);
    else if (either) groups.at(-1)?.push(term);
    else groups.push([term]);
    last = minus ? "not" : "term";
    either = false;
  }
  if (groups.length === 0) return null;
  // Longer terms first, so "deploys" is marked whole when "deploy" is a term too.
  const terms = groups.flat().sort((a, b) => b.length - a.length);
  return { groups, not, who, since, marks: new RegExp(`(${terms.map((term) => anyCase(term, quote)).join("|")})`, "gu") };
}

function holds(text: string, { groups, not }: Match): boolean {
  const lower = text.toLowerCase();
  return groups.every((group) => group.some((term) => lower.includes(term))) && !not.some((term) => lower.includes(term));
}

/** Messages that hold the match, newest first, up to `limit`. `sayings` come newest first. */
async function collect(sayings: Iterable<Saying> | AsyncIterable<Saying>, match: Match, limit: number): Promise<Excerpt[]> {
  const found: Excerpt[] = [];
  for await (const said of sayings) {
    if (match.who !== "all" && said.who !== match.who) continue;
    // ponytail: assumes records are in time order, so the first message older than `since` ends the search
    if (said.at < match.since) break;
    if (!holds(said.text, match)) continue;
    const first = said.text.search(match.marks);
    const excerpt = first > 40 ? `…${said.text.slice(first - 24, first + EXCERPT_LIMIT)}` : said.text.slice(0, EXCERPT_LIMIT);
    found.push({ who: said.who, at: said.at, parts: excerpt.split(match.marks) });
    if (found.length === limit) break;
  }
  return found;
}

/** Messages in one record that hold the match, newest first, up to `limit`. Reads the file each time. */
export function findTalk(path: string, match: Match, read: Reader, limit: number, size = CHUNK): Promise<Excerpt[]> {
  return collect(scan(path, match, read, size), match, limit);
}

/** Like `findTalk`, through the messages kept in memory. */
export async function findMessages(path: string, match: Match, read: Reader, limit: number, size = CHUNK): Promise<Excerpt[]> {
  return collect(newestFirst(await messagesOf(path, read, size)), match, limit);
}

function* newestFirst<T>(items: readonly T[]): Generator<T> {
  // Lines added meanwhile go after `length`, so they are not seen.
  for (let at = items.length - 1; at >= 0; at -= 1) yield items[at] as T;
}

const longestWord = (term: string) => term.split(" ").reduce((a, b) => (b.length > a.length ? b : a), "");

/** Sayings of one record, newest first. Only lines holding a word of the match are parsed. */
async function* scan(path: string, match: Match, read: Reader, size: number): AsyncGenerator<Saying> {
  // Every match holds a term of each group, so one group is enough to pick lines: the one whose weakest term, by its
  // longest word, is longest.
  const shortest = (group: string[]) => Math.min(...group.map((term) => longestWord(term).length));
  const group = match.groups.reduce((best, next) => (shortest(next) > shortest(best) ? next : best));
  const raw = new RegExp(group.map((term) => bytesPattern(longestWord(term))).join("|"), "g");
  for await (const chunk of chunksFromEnd(path, size)) {
    const text = chunk.toString("latin1");
    const lines: Buffer[] = [];
    raw.lastIndex = 0;
    for (let found = raw.exec(text); found; found = raw.exec(text)) {
      const end = text.indexOf("\n", found.index);
      lines.push(chunk.subarray(text.lastIndexOf("\n", found.index) + 1, end < 0 ? undefined : end));
      if (end < 0) break;
      raw.lastIndex = end;
    }
    for (const line of lines.reverse()) {
      const said = readSafely(read, line);
      if (said) yield said;
    }
  }
}

interface Cached {
  size: number;
  mtimeMs: number;
  /** Where the next read starts, after the last whole line. */
  offset: number;
  /** The bytes just before `offset`, to tell a record that grew from one written again. */
  edge: Buffer;
  /** Oldest first. */
  sayings: Saying[];
}

// ponytail: no size limit. Prompts and replies are small next to tool output, about 11 MB for 16,000 messages when
// this was written. Drop the least used records first if memory runs short.
const cache = new Map<string, Promise<Cached>>();

/**
 * Prompts and answers of a record, oldest first, kept in memory. The CLIs only add lines to their records, so a later
 * call reads only the lines added since. The cache is keyed by path, so a path must always be read with one reader.
 */
export function messagesOf(path: string, read: Reader, size = CHUNK): Promise<readonly Saying[]> {
  // Calls for one record wait for each other, so no line is added twice. A failed read starts again from the top.
  const next = (cache.get(path) ?? Promise.resolve(null)).catch(() => null).then((old) => refreshed(path, read, old, size));
  cache.set(path, next);
  return next.then(({ sayings }) => sayings);
}

/** Forgets records not in `paths`, such as ones Codex moved to its archive. */
export function forgetOthers(paths: ReadonlySet<string>): void {
  for (const path of cache.keys()) if (!paths.has(path)) cache.delete(path);
}

/** Bytes before the read position that are compared to tell a grown record from a rewritten one. */
const EDGE = 64;

async function refreshed(path: string, read: Reader, old: Cached | null, chunk: number): Promise<Cached> {
  const file = await open(path);
  try {
    const { size, mtimeMs } = await file.stat();
    if (old && old.size === size && old.mtimeMs === mtimeMs) return old;
    // A record that got shorter, or whose bytes before the last read position changed, was written again.
    const added = old !== null && size >= old.offset && (await bytesAt(file, old.offset - old.edge.length, old.edge.length)).equals(old.edge);
    const sayings = added ? old.sayings : [];
    const offset = await eachLine(
      file,
      added ? old.offset : 0,
      (line) => {
        const said = readSafely(read, line);
        if (said) sayings.push(said);
      },
      chunk,
    );
    return { size, mtimeMs, offset, edge: await bytesAt(file, Math.max(0, offset - EDGE), Math.min(EDGE, offset)), sayings };
  } finally {
    await file.close();
  }
}

async function bytesAt(file: FileHandle, position: number, length: number): Promise<Buffer> {
  // Some Node versions refuse to read into an empty buffer.
  if (length === 0) return Buffer.alloc(0);
  const bytes = Buffer.alloc(length);
  const { bytesRead } = await file.read(bytes, 0, length, position);
  return bytes.subarray(0, bytesRead);
}

/**
 * Calls `each` for every line from `from` on, and returns where the next read starts. A line counts once its line
 * break is written, so a last line still being written is read on a later call. The CLIs end every line with one.
 */
async function eachLine(file: FileHandle, from: number, each: (line: Buffer) => void, size: number): Promise<number> {
  let at = from;
  let rest = Buffer.alloc(0);
  for (;;) {
    const chunk = Buffer.allocUnsafe(size);
    const { bytesRead } = await file.read(chunk, 0, size, at);
    if (bytesRead === 0) return at - rest.length;
    at += bytesRead;
    const data = rest.length > 0 ? Buffer.concat([rest, chunk.subarray(0, bytesRead)]) : chunk.subarray(0, bytesRead);
    let start = 0;
    for (let end = data.indexOf(NEWLINE); end >= 0; end = data.indexOf(NEWLINE, start)) {
      each(data.subarray(start, end));
      start = end + 1;
    }
    rest = data.subarray(start);
  }
}

/** Sayings written before, at and after `at`, each oldest first. */
export function around<T extends { at: number }>(sayings: readonly T[], at: number, count: number) {
  // Claude Code writes a prompt queued while it worked after the later reply, so a saying at `at` is looked for first.
  const exact = sayings.findIndex((said) => said.at === at);
  const found = exact >= 0 ? exact : sayings.findIndex((said) => said.at > at);
  const start = found < 0 ? sayings.length : found;
  let end = start;
  while (end < sayings.length && sayings[end]?.at === at) end += 1;
  return { before: sayings.slice(Math.max(0, start - count), start), self: sayings.slice(start, end), after: sayings.slice(end, end + count) };
}

const quote = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

let casings: Map<string, string[]> | undefined;
/**
 * Every letter by its lower case. Upper case misses some, such as the Kelvin sign for "k". "İ" lowers to "i̇", two
 * code points, so it is listed under "i̇" and under "i", which "i̇" holds.
 */
function lettersByLowerCase(): Map<string, string[]> {
  if (casings) return casings;
  casings = new Map();
  for (let code = 0; code <= 0x10ffff; code += 1) {
    if (code >= 0xd800 && code <= 0xdfff) continue;
    const letter = String.fromCodePoint(code);
    const lower = letter.toLowerCase();
    if (lower === letter) continue;
    for (const key of new Set([lower, String.fromCodePoint(lower.codePointAt(0) ?? 0)])) casings.set(key, [...(casings.get(key) ?? []), letter]);
  }
  return casings;
}

/**
 * A pattern for `word` (lower case) in which each letter matches every letter whose lower case holds it, written
 * with `as`. This finds what `text.toLowerCase().includes(word)` finds, and some more.
 */
function anyCase(word: string, as: (text: string) => string): string {
  const letters = lettersByLowerCase();
  // "i̇", the lower case of "İ", is two code points, so it is matched as one unit.
  return Array.from(word.matchAll(/i\u0307|[\s\S]/gu), ([unit]) => {
    // Upper case is kept because lowering looks at the letters around: "Σ" alone lowers to "σ", at a word end to "ς".
    const forms = [...new Set([unit, unit.toUpperCase(), ...(letters.get(unit) ?? [])])].map(as);
    return forms.length > 1 ? `(?:${forms.join("|")})` : forms[0];
  }).join("");
}

/** `word` as it appears in a JSON line whose UTF-8 bytes are read as latin1, so lines are found without decoding. */
export function bytesPattern(word: string): string {
  return anyCase(word, (text) => quote(Buffer.from(JSON.stringify(text).slice(1, -1)).toString("latin1")));
}

/** Yields chunks of whole lines from the end of the file. Records can pass 200 MB, so they are never held in memory whole. */
async function* chunksFromEnd(path: string, size: number): AsyncGenerator<Buffer> {
  const file = await open(path);
  try {
    let at = (await file.stat()).size;
    /** End of a line whose start is earlier in the file, not read yet. */
    let rest = Buffer.alloc(0);
    while (at > 0) {
      const length = Math.min(size, at);
      at -= length;
      const chunk = Buffer.alloc(length + rest.length);
      await file.read(chunk, 0, length, at);
      rest.copy(chunk, length);
      const from = at === 0 ? 0 : chunk.indexOf(NEWLINE) + 1;
      const whole = at === 0 || from > 0;
      if (whole) yield chunk.subarray(from);
      rest = whole ? chunk.subarray(0, from) : chunk;
    }
  } finally {
    await file.close();
  }
}

const parse = <T>(line: Buffer | string): T | null => {
  try {
    return JSON.parse(line.toString());
  } catch {
    // A line that is not JSON, such as a last line still being written, is skipped.
    return null;
  }
};

/** A line in a shape the readers do not expect is skipped like one that is not JSON, so it cannot fail every search. */
function readSafely(read: Reader, line: Buffer): Saying | null {
  try {
    return read(line);
  } catch {
    return null;
  }
}

/** Text blocks of a message. Codex names them input_text and output_text in some places. */
const textOf = (content: string | Block[] = "") =>
  typeof content === "string" ? content : content.map((block) => (/^(?:input_|output_)?text$/i.test(block.type) ? block.text : "")).join("\n");

const said = (who: Saying["who"], at: number, text: string): Saying | null => (text ? { who, at, text } : null);

interface ClaudeItem {
  type: string;
  timestamp: string;
  isMeta?: boolean;
  isCompactSummary?: boolean;
  isSidechain?: boolean;
  isApiErrorMessage?: boolean;
  promptSource?: string;
  message?: { content?: string | Block[]; model?: string };
  attachment?: { type: string; commandMode?: string; isMeta?: boolean; origin?: { kind: string }; prompt?: string | Block[] };
  customTitle?: string;
  aiTitle?: string;
  cwd?: string;
}

export function readClaude(line: Buffer): Saying | null {
  // Tool results can be several MB per line, and many answer lines hold only tool calls, so both are skipped before
  // parsing. Claude Code writes JSON without spaces.
  const wanted = line.includes('"type":"user"')
    ? !line.includes('"tool_use_id":')
    : (line.includes('"type":"assistant"') && line.includes('"type":"text"')) || line.includes('"queued_command"');
  const item = wanted ? parse<ClaudeItem>(line) : null;
  if (!item || item.isSidechain) return null;
  const at = Date.parse(item.timestamp) || 0;
  if (item.type !== "assistant") return said("ask", at, plain(withoutNotices(claudeAsk(item))));
  const { content, model } = item.message ?? {};
  // Claude Code writes these answers itself. Only its error notices are worth finding.
  if (model === "<synthetic>" && !item.isApiErrorMessage) return null;
  return said("answer", at, plain(textOf(content)));
}

/** Output of commands and other tools that Claude Code gave back to the model. */
export function readClaudeOutput(line: Buffer): Saying | null {
  if (!line.includes('"tool_use_id":')) return null;
  const item = parse<ClaudeItem>(line);
  const content = item?.message?.content;
  if (!item || item.isSidechain || item.type !== "user" || !Array.isArray(content)) return null;
  const text = content.map((block) => (block.type === "tool_result" ? textOf(block.content) : "")).join("\n");
  return said("output", Date.parse(item.timestamp) || 0, plain(text));
}

/** Text a person or another agent sent. Empty for lines Claude Code added, built-in slash commands and bash mode. */
function claudeAsk({ type, attachment, message, isMeta, isCompactSummary, promptSource }: ClaudeItem): string {
  if (type === "attachment") {
    // A prompt queued while the agent was busy.
    const typed = attachment?.type === "queued_command" && attachment.commandMode === "prompt" && !attachment.isMeta;
    return typed && (attachment.origin?.kind ?? "human") === "human" ? textOf(attachment.prompt) : "";
  }
  if (type !== "user" || isMeta || isCompactSummary) return "";
  const text = textOf(message?.content);
  // For a skill, the person typed only its name and arguments.
  if (text.startsWith("<command-message>")) {
    const inside = (tag: string) => text.split(`<${tag}>`)[1]?.split(`</${tag}>`)[0] ?? "";
    return `${inside("command-name")} ${inside("command-args")}`;
  }
  // Claude Code 2.1.296 and later set promptSource on prompts. Lines without it are built-in slash commands, their
  // output, interrupt marks and bash mode, and `system` lines are task notifications.
  return !promptSource || promptSource === "system" ? "" : text;
}

interface CodexItem {
  type: string;
  timestamp: string;
  payload?: {
    type?: string;
    message?: string;
    output?: string | Block[];
    item?: { type?: string; content?: Block[]; aggregated_output?: string; result?: { content?: Block[] } | null };
    id?: string;
    cwd?: string;
    source?: unknown;
  };
}

export function readCodex(line: Buffer): Saying | null {
  if (!line.includes('"type":"event_msg"')) return null;
  const kinds = ['"type":"user_message"', '"type":"agent_message"', '"type":"UserMessage"', '"type":"AgentMessage"'];
  const item = kinds.some((kind) => line.includes(kind)) ? parse<CodexItem>(line) : null;
  const { type, message = "", item: entry } = item?.payload ?? {};
  const at = Date.parse(item?.timestamp ?? "") || 0;
  // Older format, seen up to Codex 0.147.
  if (type === "user_message") return said("ask", at, plain(withoutNotices(message)));
  if (type === "agent_message") return said("answer", at, plain(message));
  // Newer format, seen from Codex 0.147.
  if (type !== "item_completed") return null;
  if (entry?.type === "UserMessage") return said("ask", at, plain(withoutNotices(textOf(entry.content))));
  if (entry?.type === "AgentMessage") return said("answer", at, plain(textOf(entry.content)));
  return null;
}

/** Output of commands and other tools in a Codex record. */
export function readCodexOutput(line: Buffer): Saying | null {
  const kinds = ['"type":"function_call_output"', '"type":"custom_tool_call_output"', '"type":"CommandExecution"', '"type":"McpToolCall"'];
  const item = kinds.some((kind) => line.includes(kind)) ? parse<CodexItem>(line) : null;
  const { type, output = "", item: entry } = item?.payload ?? {};
  const at = Date.parse(item?.timestamp ?? "") || 0;
  // What the model read back.
  if (item?.type === "response_item" && (type === "function_call_output" || type === "custom_tool_call_output")) return said("output", at, plain(textOf(output)));
  // From Codex 0.147, commands and MCP tool calls are also written as item_completed events, so one command's output
  // can match twice.
  if (type !== "item_completed") return null;
  if (entry?.type === "CommandExecution") return said("output", at, plain(entry.aggregated_output ?? ""));
  if (entry?.type === "McpToolCall") return said("output", at, plain(textOf(entry.result?.content)));
  return null;
}

interface KimiItem {
  type: string;
  time?: number;
  message?: { role?: string; origin?: { kind?: string }; content?: Block[] };
  event?: { type?: string; part?: Block; result?: { output?: string | Block[] } };
}

export function readKimi(line: Buffer): Saying | null {
  if (!line.includes('"type":"context.append_message"') && !line.includes('"type":"content.part"')) return null;
  const item = parse<KimiItem>(line);
  const at = item?.time ?? 0;
  if (item?.type === "context.append_message") {
    const { role, origin, content } = item.message ?? {};
    // Other origins are text Kimi adds: injected reminders, background task results, cron fires and skill instructions.
    if (role !== "user" || origin?.kind !== "user") return null;
    return said("ask", at, plain(withoutNotices(textOf(content))));
  }
  const { type, part } = item?.event ?? {};
  if (item?.type !== "context.append_loop_event" || type !== "content.part" || part?.type !== "text") return null;
  return said("answer", at, plain(part.text ?? ""));
}

/** Output of tools in a Kimi record. */
export function readKimiOutput(line: Buffer): Saying | null {
  if (!line.includes('"type":"tool.result"')) return null;
  const item = parse<KimiItem>(line);
  const { type, result } = item?.event ?? {};
  if (item?.type !== "context.append_loop_event" || type !== "tool.result") return null;
  return said("output", item.time ?? 0, plain(textOf(result?.output)));
}

export interface About {
  folder: string;
  title: string;
}

/** Folder and title of a Claude record. Both are near the end, so only the last chunks are read. */
export async function aboutClaude(path: string, size = CHUNK): Promise<About> {
  let folder = "";
  let custom = "";
  let ai = "";
  let chunks = 0;
  for await (const chunk of chunksFromEnd(path, size)) {
    for (const line of chunk.toString().split("\n").reverse()) {
      const titled = line.includes('"type":"custom-title"') || line.includes('"type":"ai-title"');
      if (!titled && (folder || !line.includes('"cwd":"'))) continue;
      const item = parse<ClaudeItem>(line);
      folder ||= item?.cwd ?? "";
      custom ||= item?.customTitle ?? "";
      ai ||= item?.aiTitle ?? "";
      if (folder && custom) break;
    }
    // ponytail: stops at the first chunk holding a title, so a custom title in an earlier chunk loses to the AI title
    // there. With no title in the last two chunks, the folder name is shown.
    if ((folder && (custom || ai)) || (chunks += 1) >= TITLE_CHUNKS) break;
  }
  return { folder, title: custom || ai };
}

/** Folder of a Codex record from its first line, and whether a subagent wrote it. */
export async function aboutCodex(path: string): Promise<{ folder: string; subagent: boolean }> {
  const file = await open(path);
  try {
    // The first line also holds the system prompt, which stays well under this size.
    const head = Buffer.alloc(256 * 1024);
    const { bytesRead } = await file.read(head, 0, head.length, 0);
    const end = head.subarray(0, bytesRead).indexOf(NEWLINE);
    const { payload } = parse<CodexItem>(head.subarray(0, end < 0 ? bytesRead : end)) ?? {};
    return { folder: payload?.cwd ?? "", subagent: typeof payload?.source === "object" && payload.source !== null };
  } finally {
    await file.close();
  }
}

/** Codex thread names by ID. Later lines rename earlier ones. */
export async function codexTitles(path: string): Promise<Map<string, string>> {
  const titles = new Map<string, string>();
  const text = await readFile(path, "utf8").catch(() => "");
  for (const line of text.split("\n")) {
    const item = parse<{ id?: string; thread_name?: string }>(line);
    if (item?.id && item.thread_name) titles.set(item.id, item.thread_name);
  }
  return titles;
}

/** Folder and title of a Kimi record, from `state.json` in its session folder. */
export async function aboutKimi(path: string): Promise<About> {
  const state = parse<{ cwd?: string; title?: string; lastPrompt?: string }>(
    await readFile(join(dirname(path), "..", "..", "state.json"), "utf8").catch(() => ""),
  );
  return { folder: state?.cwd ?? "", title: (state?.title || state?.lastPrompt || "").replace(/\s+/g, " ").trim().slice(0, 120) };
}

const SYMBOLS: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/**
 * Removes notices Paseo adds to prompts (agent finished, permission needed, schedules) and keeps text from people
 * and other agents. Paseo marks the sender right after the text. Up to 0.18.0 it wrapped and escaped the text.
 */
function withoutNotices(text: string): string {
  const parts = text
    .replace(/<paseo-system([^>]*)>\n([\s\S]*?)\n<\/paseo-system>/g, (_, marks: string, body: string) =>
      marks.includes('kind="agent-message"') ? body.replace(/&(amp|lt|gt|quot|apos);/g, (symbol, name) => SYMBOLS[name] ?? symbol) : "",
    )
    .split(/\n\n<paseo-message kind="([a-z-]+)"[^>]*\/>/);
  // Text and its sender alternate. Text without a sender came from a person.
  return parts.filter((_, at) => at % 2 === 0 && /^(user|agent)-message$/.test(parts[at + 1] ?? "user-message")).join("\n");
}

/** One line without line breaks, code fences, table bars, headings, quotes, bold marks, inline code marks and link addresses. */
function plain(text: string): string {
  return text
    .replace(/<\/?pasted_content[^>]*>/g, " ")
    .replace(/^\s*```.*$/gm, "")
    .replace(/^[\s|:-]+$/gm, " ")
    .replace(/^\s*\|.*\|\s*$/gm, (row) => row.replaceAll("|", " "))
    .replace(/^\s*(?:#{1,6}|>)\s+/gm, "")
    .replace(/\[([^\]\n]+)\]\([^)\s]+\)/g, "$1")
    .replace(/\*\*(\S(?:.*?\S)?)\*\*/g, "$1")
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}
