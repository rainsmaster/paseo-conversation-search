import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const TOOLS = ["claude", "codex", "kimi"] as const;
const tool = z.enum(TOOLS);
export type Tool = z.infer<typeof tool>;

const filters = z.object({
  /** Words and "quoted phrases". A message matches when it contains all of them, ignoring case, also inside longer words. */
  query: z.string(),
  tools: z.array(tool).min(1),
  /** Only messages written at or after this time (ms). 0 means any time. */
  since: z.number(),
  who: z.enum(["all", "ask", "answer"]),
});
export type Filters = z.infer<typeof filters>;

const hit = z.object({
  who: z.enum(["ask", "answer"]),
  at: z.number(),
  /** Excerpt starting a little before the first match. Odd entries are the matched text. */
  parts: z.array(z.string()),
});
export type Hit = z.infer<typeof hit>;

/** One conversation record. The client sends these back to load every match. */
const talkRef = z.object({ tool, sessionId: z.string() });
export type TalkRef = z.infer<typeof talkRef>;

const foundWorkspace = z.object({
  workspaceId: z.string(),
  /** Agent with the most recent match. */
  agentId: z.string(),
  title: z.string(),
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

/** Imports a CLI conversation as a Paseo agent. */
export const importTalk = defineRpc({
  name: "talks.import",
  input: talkRef,
  output: z.object({ agentId: z.string() }),
});
