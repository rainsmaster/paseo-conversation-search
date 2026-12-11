import { isAbsolute } from "node:path";
import { defineAgentTool } from "@getpaseo/plugin/server";
import { z } from "zod";
import { type Filters, type Message, TOOL_NAMES, TOOLS } from "../shared/rpc.ts";
import { matchOf } from "./records.ts";
import { aroundOf, matchesOf, SPEAKERS } from "./search.ts";

// Tools every agent gets, to find what earlier conversations on this host decided.

const DAY = 24 * 60 * 60 * 1000;
/** Characters of each message the read tool returns. */
const READ_LIMIT = 8_000;

const time = (at: number) => new Date(at).toISOString();

export const searchConversations = defineAgentTool({
  name: "search_past_conversations",
  description:
    "Search the prompts and replies of past Claude Code, Codex and Kimi Code conversations on this host, including archived Paseo workspaces and sessions started in a terminal. Your own conversation and subagent conversations are left out. Tool output is not searched. Returns the newest matches, at most three from each Paseo workspace or terminal conversation, each with a short excerpt. Pass a match's tool, sessionId and at to read_past_conversation to read the prompts and replies around it.",
  input: z.object({
    query: z
      .string()
      .min(1)
      .describe(
        'Words a message must all contain, ignoring case, also inside longer words. "quoted phrase" for words in a row, a OR b (OR in capitals) for either, -word or -"phrase" to leave out messages containing it.',
      ),
    days: z.number().int().positive().optional().describe("Only messages from the last N days."),
    who: z
      .enum(["all", "ask", "answer"])
      .default("all")
      .describe('"all" for prompts and replies, "ask" for prompts only, "answer" for replies only.'),
    folder: z
      .string()
      .refine(isAbsolute, "Pass an absolute folder path.")
      .optional()
      .describe("Only conversations that ran in this absolute folder or below it."),
    limit: z.number().int().min(1).max(50).default(10).describe("Most matches to return, newest first."),
  }),
  async execute({ query, days, who, folder = "", limit }, { agent, paseo }) {
    const filters: Filters = { query, tools: [...TOOLS], since: days ? Date.now() - days * DAY : 0, who, folder, output: false };
    if (!matchOf(filters)) return { isError: true, text: "The query has no word to find. A query of only -words finds nothing." };
    const found = await matchesOf(paseo, filters, limit, agent.id);
    if (found.length === 0) return { text: "No past message matches." };
    return {
      text: found
        .map(({ hit, title, folder: where }, index) =>
          [
            `${index + 1}. ${SPEAKERS[hit.who]} in "${title}" (${[TOOL_NAMES[hit.tool], where].filter(Boolean).join(", ")}), ${time(hit.at)}`,
            `   ${hit.parts.join("")}`,
            `   tool=${hit.tool} sessionId=${hit.sessionId} at=${hit.at}`,
          ].join("\n"),
        )
        .join("\n\n"),
    };
  },
});

export const readConversation = defineAgentTool({
  name: "read_past_conversation",
  description:
    "Read a prompt or reply that search_past_conversations found, with the prompts and replies written before and after it. Each message comes as one line, with most Markdown marks removed, cut to 8,000 characters. Pass the tool, sessionId and at values printed with the match.",
  input: z.object({
    tool: z.enum(TOOLS),
    sessionId: z.string(),
    at: z.number().describe("The number after at= in the match, in milliseconds, exactly as printed."),
    around: z.number().int().min(0).max(20).default(3).describe("Messages to read before and after it."),
  }),
  async execute({ tool, sessionId, at, around }) {
    const read = await aroundOf({ tool, sessionId, at }, around, READ_LIMIT).catch((error: unknown) => {
      if (error instanceof Error && error.message === "record-missing") return null;
      throw error;
    });
    if (!read)
      return {
        isError: true,
        text: `No conversation record for tool=${tool} sessionId=${sessionId}. It may have been deleted, or the values did not come from search_past_conversations.`,
      };
    const { before, self, after } = read;
    if (self.length === 0)
      return { isError: true, text: `No prompt or reply at at=${at} in this conversation. Search again and pass the values exactly as printed.` };
    const line = ({ who, at, text }: Message, mark = "") => `${mark}[${time(at)} ${SPEAKERS[who]}] ${text}`;
    return { text: [...before.map((said) => line(said)), ...self.map((said) => line(said, ">> ")), ...after.map((said) => line(said))].join("\n\n") };
  },
});
