import assert from "node:assert/strict";
import { test } from "node:test";
import { paramsOf, type Search, searchOf, sinceOf } from "./params.ts";

test("params: defaults are left out and read back", () => {
  const search: Search = { query: "deploy", tools: ["claude", "codex", "kimi"], period: "any", who: "all", folder: "", output: false };
  assert.deepEqual(paramsOf(search), { q: "deploy" });
  assert.deepEqual(searchOf(paramsOf(search)), search);
  const narrow: Search = { query: '"release notes"', tools: ["codex"], period: "week", who: "answer", folder: "/Users/me/repo", output: true };
  assert.deepEqual(searchOf(paramsOf(narrow)), narrow);
});

test("params: unknown values fall back to defaults", () => {
  assert.deepEqual(searchOf({ tools: "gemini", period: "year", who: "tool", output: "yes" }), {
    query: "",
    tools: ["claude", "codex", "kimi"],
    period: "any",
    who: "all",
    folder: "",
    output: false,
  });
  assert.deepEqual(searchOf({ tools: "kimi,claude" }).tools, ["claude", "kimi"]);
});

test("periods start at midnight today or count back whole days", () => {
  const now = new Date(2026, 11, 7, 15, 30).getTime();
  assert.equal(sinceOf("any", now), 0);
  assert.equal(sinceOf("day", now), new Date(2026, 11, 7).getTime());
  assert.equal(sinceOf("week", now), now - 7 * 86_400_000);
  assert.equal(sinceOf("month", now), now - 30 * 86_400_000);
});
