import type { PluginServerContext } from "@getpaseo/plugin/server";
import { aroundHit, attachableMessages, importTalk, moreHits, searchTalks } from "./shared/rpc.ts";
import { allHits, aroundOf, attachable, importRecord, search } from "./server/search.ts";
import { readConversation, searchConversations } from "./server/tools.ts";

export default function contribute(server: PluginServerContext) {
  server.handle(searchTalks, (filters, { paseo }) => search(paseo, filters));
  server.handle(moreHits, ({ talks, ...filters }) => allHits(filters, talks));
  server.handle(aroundHit, (hit) => aroundOf(hit));
  server.handle(importTalk, (talk) => importRecord(talk));
  server.handle(attachableMessages, ({ query }, { paseo }) => attachable(paseo, query));
  server.addHook("agent.open.before", async ({ request }) => ({ ...request, tools: [...request.tools, searchConversations, readConversation] }));
  return () => {};
}
