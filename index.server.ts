import type { PluginServerContext } from "@getpaseo/plugin/server";
import { importTalk, moreHits, searchTalks } from "./shared/rpc.ts";
import { allHits, importRecord, search } from "./server/search.ts";

export default function contribute(server: PluginServerContext) {
  server.handle(searchTalks, (filters, { paseo }) => search(paseo, filters));
  server.handle(moreHits, ({ talks, ...filters }) => allHits(filters, talks));
  server.handle(importTalk, (talk) => importRecord(talk));
  return () => {};
}
