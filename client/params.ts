import type { PluginScreenParams } from "@getpaseo/plugin/client";
import { type Filters, type Tool, TOOLS } from "../shared/rpc.ts";

export const PERIODS = ["any", "day", "week", "month"] as const;
export const WHO = ["all", "ask", "answer"] as const;

/** What the screen searches for. It lives in the screen params so going back restores a search. */
export interface Search {
  query: string;
  tools: Tool[];
  period: (typeof PERIODS)[number];
  who: Filters["who"];
  /** Empty for any folder. */
  folder: string;
  /** Only with who "all". */
  output: boolean;
}

export function searchOf(params: PluginScreenParams): Search {
  const tools = TOOLS.filter((tool) => (params.tools ?? TOOLS.join(",")).split(",").includes(tool));
  return {
    query: params.q ?? "",
    tools: tools.length > 0 ? tools : [...TOOLS],
    period: PERIODS.find((period) => period === params.period) ?? "any",
    who: WHO.find((who) => who === params.who) ?? "all",
    folder: params.folder ?? "",
    output: params.output === "1",
  };
}

/** RPC input. The period start is taken when the request runs. */
export const filtersOf = ({ query, tools, period, who, folder, output }: Search): Filters => ({ query, tools, since: sinceOf(period), who, folder, output });

export function paramsOf({ query, tools, period, who, folder, output }: Search): PluginScreenParams {
  return {
    ...(query ? { q: query } : {}),
    ...(tools.length < TOOLS.length ? { tools: tools.join(",") } : {}),
    ...(period !== "any" ? { period } : {}),
    ...(who !== "all" ? { who } : {}),
    ...(folder ? { folder } : {}),
    ...(output ? { output: "1" } : {}),
  };
}

const DAY = 24 * 60 * 60 * 1000;

/** Start of each period, for the time a search runs. */
export function sinceOf(period: string, now = Date.now()): number {
  if (period === "day") return new Date(now).setHours(0, 0, 0, 0);
  if (period === "week") return now - 7 * DAY;
  if (period === "month") return now - 30 * DAY;
  return 0;
}
