import { defineRpc, PluginAttachmentSearchPayloadSchema } from "@getpaseo/plugin";
import { z } from "zod";

export const TOOLS = ["claude", "codex", "kimi"] as const;
const tool = z.enum(TOOLS);
export type Tool = z.infer<typeof tool>;
export const TOOL_NAMES = { claude: "Claude Code", codex: "Codex", kimi: "Kimi" } as const;

const filters = z.object({
  /**
   * Words and "quoted phrases" a message must all contain, ignoring case, also inside longer words. `a OR b` takes
   * either, and `-word` leaves out messages that contain it.
   */
  query: z.string(),
  tools: z.array(tool).min(1),
  /** Only messages written at or after this time (ms). 0 means any time. */
  since: z.number(),
  who: z.enum(["all", "ask", "answer"]),
  /** Only conversations that ran in this folder or below it. Empty means any folder. */
  folder: z.string().default(""),
  /** Also search the output of commands and other tools, only with who "all". Those are read from the records each time, so it is slower. */
  output: z.boolean().default(false),
});
export type Filters = z.infer<typeof filters>;

const who = z.enum(["ask", "answer", "output"]);
export type Who = z.infer<typeof who>;

/** One conversation record. The client sends these back to load every match or the messages around one. */
const talkRef = z.object({ tool, sessionId: z.string() });
export type TalkRef = z.infer<typeof talkRef>;

const hit = talkRef.extend({
  who,
  at: z.number(),
  /** Excerpt starting a little before the first match. Odd entries are the matched text. */
  parts: z.array(z.string()),
});
export type Hit = z.infer<typeof hit>;

const foundWorkspace = z.object({
  workspaceId: z.string(),
  /** Agent with the most recent match. */
  agentId: z.string(),
  title: z.string(),
  /** Folder of the agent with the most recent match. */
  folder: z.string(),
  /** Not in the workspace list any more. */
  archived: z.boolean(),
  usedAt: z.number(),
  /** Most recent three. */
  hits: z.array(hit),
  talks: z.array(talkRef),
  /** More than three matches. */
  more: z.boolean(),
});
export type FoundWorkspace = z.infer<typeof foundWorkspace>;

/** A conversation that belongs to no Paseo agent, such as one started in a terminal. */
const foundCli = talkRef.extend({
  /** Working directory, empty when unknown. */
  folder: z.string(),
  title: z.string(),
  usedAt: z.number(),
  hits: z.array(hit),
  more: z.boolean(),
  /** Shell command that resumes this conversation. */
  resume: z.string(),
});
export type FoundCli = z.infer<typeof foundCli>;

export const searchTalks = defineRpc({
  name: "talks.search",
  input: filters,
  output: z.object({
    workspaces: z.array(foundWorkspace),
    cli: z.array(foundCli),
    /** Tools whose Paseo provider is available, so their CLI conversations can be imported. */
    importable: z.array(tool),
  }),
});

/** Every match in some conversations, newest first, up to 300. `cut` means there are more. */
export const moreHits = defineRpc({
  name: "talks.hits",
  input: filters.extend({ talks: z.array(talkRef).min(1) }),
  output: z.object({ hits: z.array(hit), cut: z.boolean() }),
});

const message = z.object({ who, at: z.number(), text: z.string() });
export type Message = z.infer<typeof message>;

/**
 * Prompts and replies around a time in one conversation, oldest first. `self` holds the prompts and replies written at
 * exactly that time, so it is empty for a tool output match or a time no message has.
 */
export const aroundHit = defineRpc({
  name: "talks.around",
  input: talkRef.extend({ at: z.number() }),
  output: z.object({ before: z.array(message), self: z.array(message), after: z.array(message) }),
});

/** Imports a CLI conversation as a Paseo agent. */
export const importTalk = defineRpc({
  name: "talks.import",
  input: talkRef,
  output: z.object({ agentId: z.string() }),
});

/** Messages to attach to a prompt. Paseo's attachment picker sends only the query. */
export const attachableMessages = defineRpc({
  name: "talks.attachable",
  input: z.object({ query: z.string() }),
  output: PluginAttachmentSearchPayloadSchema,
});
