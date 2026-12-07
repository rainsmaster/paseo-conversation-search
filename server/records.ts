import { open, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Filters, Hit } from "../shared/rpc.ts";

// Reads the JSON Lines records that Claude Code 2.1.296 to 2.1.337, Codex 0.119 to 0.170 and Kimi Code CLI 2.8 write.
// Only this file knows those formats.

interface Block {
  type: string;
  text?: string;
}

/** A message a person sent or an answer the agent wrote. */
export interface Saying {
  who: Hit["who"];
  at: number;
  text: string;
}

/** Reads one record line. Returns null for every other kind of line. */
export type Reader = (line: Buffer) => Saying | null;

/** What a search looks for, prepared once per request. */
export interface Match {
  /** Lower-case words and phrases that must all be in one message. */
  terms: string[];
  who: Filters["who"];
  since: number;
}

const CHUNK = 4 * 1024 * 1024;
const NEWLINE = 10;
const EXCERPT_LIMIT = 300;
/** Chunks read from the end to find a Claude record's title, about 8 MB. */
const TITLE_CHUNKS = 2;

/** Splits a query into lower-case words and "quoted phrases". Null when nothing is left to find. */
export function matchOf({ query, who, since }: Pick<Filters, "query" | "who" | "since">): Match | null {
  const terms = Array.from(query.matchAll(/"([^"]*)"?|(\S+)/g), ([, phrase, word]) => (phrase ?? word).replace(/\s+/g, " ").trim().toLowerCase());
  const kept = terms.filter(Boolean);
  return kept.length > 0 ? { terms: kept, who, since } : null;
}

/** Messages in one record that contain every term, newest first, up to `limit`. */
export async function findTalk(path: string, match: Match, read: Reader, limit: number, size = CHUNK): Promise<Hit[]> {
  const hits: Hit[] = [];
  const { terms, who, since } = match;
  const marks = new RegExp(`(${terms.map((term) => anyCase(term, quote)).join("|")})`, "gu");
  // Only lines holding the longest word are parsed.
  const longest = terms.flatMap((term) => term.split(" ")).reduce((a, b) => (b.length > a.length ? b : a), "");
  const raw = new RegExp(bytesPattern(longest), "g");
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
      const said = read(line);
      if (!said || (who !== "all" && said.who !== who)) continue;
      // ponytail: assumes records are in time order, so the first older match ends the search
      if (said.at < since) return hits;
      const lower = said.text.toLowerCase();
      if (!terms.every((term) => lower.includes(term))) continue;
      const first = said.text.search(marks);
      const excerpt = first > 40 ? `…${said.text.slice(first - 24, first + EXCERPT_LIMIT)}` : said.text.slice(0, EXCERPT_LIMIT);
      hits.push({ who: said.who, at: said.at, parts: excerpt.split(marks) });
      if (hits.length === limit) return hits;
    }
  }
  return hits;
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

/** Yields chunks of whole lines from the end of the file. Records can pass 200 MB, so they are never read whole. */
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
    // The last line can be half written.
    return null;
  }
};

const textOf = (content: string | Block[] = "") =>
  typeof content === "string" ? content : content.map((block) => (block.type.toLowerCase() === "text" ? block.text : "")).join("\n");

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
  // Tool results can be several MB per line, so they are skipped before parsing.
  const wanted = line.includes('"type":"user"') ? !line.includes('"tool_use_id":') : line.includes('"type":"assistant"') || line.includes('"queued_command"');
  const item = wanted ? parse<ClaudeItem>(line) : null;
  if (!item || item.isSidechain) return null;
  const at = Date.parse(item.timestamp) || 0;
  if (item.type !== "assistant") return said("ask", at, plain(withoutNotices(claudeAsk(item))));
  const { content, model } = item.message ?? {};
  // Claude Code writes these answers itself. Only its error notices are worth finding.
  if (model === "<synthetic>" && !item.isApiErrorMessage) return null;
  return said("answer", at, plain(textOf(content)));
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
    item?: { type?: string; content?: Block[] };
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

interface KimiItem {
  type: string;
  time?: number;
  message?: { role?: string; origin?: { kind?: string }; content?: Block[] };
  event?: { type?: string; part?: Block };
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

/** Strips Markdown marks and line breaks into one line. */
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
