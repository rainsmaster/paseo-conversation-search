import assert from "node:assert/strict";
import { appendFile, mkdtemp, mkdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Filters } from "../shared/rpc.ts";
import {
  aboutClaude,
  aboutCodex,
  aboutKimi,
  around,
  codexTitles,
  type Excerpt,
  findMessages,
  findTalk,
  matchOf,
  messagesOf,
  type Reader,
  readClaude,
  readClaudeOutput,
  readCodex,
  readCodexOutput,
  readKimi,
  readKimiOutput,
} from "./records.ts";

const folder = await mkdtemp(join(tmpdir(), "conversation-search-"));
after(() => rm(folder, { recursive: true }));

let minute = 0;
const time = () => Date.UTC(2026, 11, 3, 0, (minute += 1));
const stamp = () => new Date(time()).toISOString();

/** A prompt a person typed. `patch` makes other kinds of user lines. */
const ask = (content: unknown, patch: object = {}) => ({
  type: "user",
  promptSource: "typed",
  timestamp: stamp(),
  message: { role: "user", content },
  ...patch,
});
/** A prompt queued while the agent was busy. */
const queued = (prompt: unknown, patch: object = {}) => ({
  type: "attachment",
  timestamp: stamp(),
  attachment: { type: "queued_command", commandMode: "prompt", origin: { kind: "human" }, prompt, ...patch },
});
const answer = (text: string | null, patch: object = {}, message: object = {}) => ({
  type: "assistant",
  timestamp: stamp(),
  message: {
    model: "claude-opus-5-5",
    content: text === null ? [{ type: "tool_use", id: "t1", name: "Bash", input: {} }] : [{ type: "text", text }],
    ...message,
  },
  ...patch,
});
const toolResult = (text: string) => ({
  type: "user",
  timestamp: stamp(),
  message: { role: "user", content: [{ tool_use_id: "t1", type: "tool_result", content: text }] },
});

let files = 0;
/** A record with one item per line. `tail` is a half-written last line. */
async function record(items: object[], tail = ""): Promise<string> {
  const path = join(folder, `${(files += 1)}.jsonl`);
  await writeFile(path, items.map((item) => `${JSON.stringify(item)}\n`).join("") + tail);
  return path;
}

const ANY: Pick<Filters, "who" | "since"> = { who: "all", since: 0 };
const matching = (query: string, filters: Partial<Filters> = {}) => {
  const match = matchOf({ query, ...ANY, ...filters });
  assert.ok(match, query);
  return match;
};
const shown = (hits: Excerpt[]) => hits.map((hit) => `${hit.who} ${hit.parts.join("")}`);
/** Found messages as `who text`, newest first. Reading the file and reading through memory must find the same. */
const found = async (
  path: string,
  query: string,
  { read = readClaude, limit = 3, size, ...filters }: Partial<Filters> & { read?: Reader; limit?: number; size?: number } = {},
) => {
  const match = matching(query, filters);
  const scanned = shown(await findTalk(path, match, read, limit, size));
  assert.deepEqual(shown(await findMessages(path, match, read, limit, size)), scanned, "kept in memory");
  return scanned;
};
/** Found tool output. It is only read from the file. */
const outputs = async (path: string, query: string, read: Reader) => shown(await findTalk(path, matching(query), read, 10));

test("query: words and quoted phrases, lower case", () => {
  const groups = (query: string) => matching(query).groups;
  assert.deepEqual(groups('Deploy  "Release   Notes" jenkins'), [["deploy"], ["release notes"], ["jenkins"]]);
  assert.deepEqual(groups('"unfinished phrase'), [["unfinished phrase"]]);
  assert.equal(matchOf({ query: ' "" ', ...ANY }), null);
  assert.equal(matchOf({ query: "", ...ANY }), null);
});

test("query: OR between terms takes either, - leaves out", () => {
  const groups = (query: string) => matching(query).groups;
  assert.deepEqual(groups('deploy jenkins OR github OR "git lab"'), [["deploy"], ["jenkins", "github", "git lab"]]);
  // Only an unquoted, upper case OR that follows a term joins.
  assert.deepEqual(groups('OR deploy or "OR" build OR'), [["or"], ["deploy"], ["or"], ["or"], ["build"]]);
  const match = matching('deploy -jenkins -"Dry  Run" "-v"');
  assert.deepEqual([match.groups, match.not], [[["deploy"], ["-v"]], ["jenkins", "dry run"]]);
  assert.equal(matchOf({ query: "-jenkins", ...ANY }), null);
  // A command line option is a word, not a term to leave out.
  assert.deepEqual([matching("git push --force").groups, matching("git push --force").not], [[["git"], ["push"], ["--force"]], []]);
  assert.deepEqual(matching("--force").groups, [["--force"]]);
  // An OR after a left-out term joins nothing.
  const after = (query: string) => [matching(query).groups, matching(query).not];
  assert.deepEqual(after("-jenkins OR github"), [[["github"]], ["jenkins"]]);
  assert.deepEqual(after("deploy -jenkins OR github"), [[["deploy"], ["github"]], ["jenkins"]]);
});

test("claude: prompts people typed", async () => {
  const image = { type: "image", source: { type: "base64", data: "AAAA" } };
  const skill = "<command-message>review</command-message>\n<command-name>/review</command-name>\n<command-args>probe the diff</command-args>";
  const path = await record([
    ask("probe one"),
    ask([image, { type: "text", text: "probe with image" }], { promptSource: "sdk" }),
    queued("probe queued"),
    queued([{ type: "text", text: "probe queued image" }, image], { origin: undefined }),
    ask(skill, { promptSource: undefined }),
    ask('look <pasted_content id="1">probe pasted</pasted_content id="1">'),
  ]);
  assert.deepEqual(await found(path, "probe", { limit: 10 }), [
    "ask look probe pasted",
    "ask /review probe the diff",
    "ask probe queued image",
    "ask probe queued",
    "ask probe with image",
    "ask probe one",
  ]);
});

test("claude: prompts other agents sent count, Paseo notices do not", async () => {
  const mark = (kind: string, text: string, rest = "") =>
    `${text}\n\n<paseo-message kind="${kind}" message-id="m1" source-agent-id="a1" source-agent-title="&quot;a&quot; task"${rest} length="${text.length}"/>`;
  const notice = mark("agent-notification", "Agent a1 probe finished.", ' event="finished"');
  const wrapped = '<paseo-system version="1" kind="agent-message" source-agent-id="a1" message-id="m1">\nprobe: &quot;A &amp;amp; B&quot;\n</paseo-system>';
  const path = await record([
    ask(mark("agent-message", "probe the\nwatcher"), { promptSource: "sdk" }),
    ask(`${notice}\n\n${mark("user-message", "probe <paseo-message here")}`, { promptSource: "sdk" }),
    ask(`${mark("user-message", "probe again")}\n${notice}`, { promptSource: "sdk" }),
    // Paseo 0.18.0 and older.
    ask(wrapped, { promptSource: "sdk" }),
    ask(notice, { promptSource: "sdk" }),
  ]);
  assert.deepEqual(await found(path, "probe", { limit: 10 }), [
    'ask probe: "A &amp; B"',
    "ask probe again",
    "ask probe <paseo-message here",
    "ask probe the watcher",
  ]);
});

test("claude: lines that are not prompts", async () => {
  const path = await record([
    toolResult("probe tool result"),
    ask("probe meta", { isMeta: true }),
    ask("probe summary", { isCompactSummary: true }),
    ask("probe sidechain", { isSidechain: true }),
    ask("probe system", { promptSource: "system" }),
    ask("<command-name>/compact</command-name> probe", { promptSource: undefined }),
    ask("<paseo-system>\nprobe schedule\n</paseo-system>"),
    queued('Agent a1 probe.\n\n<paseo-message kind="agent-notification" message-id="m1" source-agent-id="a1" length="15"/>', { origin: undefined }),
    queued("probe task", { commandMode: "task-notification", origin: { kind: "task-notification" } }),
    queued("probe peer", { isMeta: true, origin: { kind: "peer" } }),
    ask("probe typed"),
  ]);
  assert.deepEqual(await found(path, "probe", { limit: 20 }), ["ask probe typed"]);
});

test("claude: answers, without sidechains or synthetic replies other than API errors", async () => {
  const path = await record([
    answer("probe first"),
    answer(null),
    answer("probe sidechain", { isSidechain: true }),
    answer("probe No response requested.", {}, { model: "<synthetic>" }),
    answer("probe API Error: 529", { isApiErrorMessage: true }, { model: "<synthetic>" }),
  ]);
  assert.deepEqual(await found(path, "probe", { limit: 10 }), ["answer probe API Error: 529", "answer probe first"]);
});

test("a half-written last line is skipped", async () => {
  const half = JSON.stringify(answer("probe writing")).slice(0, -20);
  assert.deepEqual(await found(await record([ask("probe"), answer("probe done")], half), "probe"), ["answer probe done", "ask probe"]);
});

test("a line in a shape the readers do not expect is skipped", async () => {
  assert.deepEqual(await found(await record([ask(null, { note: "probe" }), ask("probe kept")]), "probe"), ["ask probe kept"]);
});

test("chunk size does not change the result", async () => {
  const items = [ask("compare 날씨 results"), answer("filler ".repeat(40)), toolResult("날씨 ".repeat(50)), answer("날씨 rows 12"), ask("next"), answer(null)];
  const whole = await found(await record(items), "날씨");
  assert.deepEqual(whole, ["answer 날씨 rows 12", "ask compare 날씨 results"]);
  // Each size gets its own record, as a record is kept in memory after its first read.
  for (const size of [7, 64, 257]) assert.deepEqual(await found(await record(items), "날씨", { size }), whole, `${size} bytes`);
});

test("memory: a later read takes only the lines added, and a record written again is read again", async () => {
  const texts = async (path: string) => (await messagesOf(path, readClaude)).map(({ text }) => text);
  const path = await record([ask("probe one")]);
  const first = await messagesOf(path, readClaude);
  const half = `${JSON.stringify(answer("probe half"))}\n`;
  await appendFile(path, `${JSON.stringify(ask("probe two"))}\n${half.slice(0, 20)}`);
  assert.equal(await messagesOf(path, readClaude), first, "the same list, grown");
  assert.deepEqual(await texts(path), ["probe one", "probe two"]);
  // A line is read once its line break is written.
  await appendFile(path, half.slice(20));
  assert.deepEqual(await texts(path), ["probe one", "probe two", "probe half"]);
  const replaced = `${JSON.stringify(ask("probe replaced"))}\n${JSON.stringify(answer("probe written again"))}\n${"x".repeat(400)}\n`;
  await writeFile(path, replaced);
  assert.deepEqual(await texts(path), ["probe replaced", "probe written again"]);
  // The same size as before, so only the bytes before the read position tell that it was written again.
  const short = `${JSON.stringify(ask("short"))}\n`;
  await writeFile(path, `${short}${"y".repeat(replaced.length - short.length - 1)}\n`);
  // Keeps the test from depending on the file system's time resolution.
  await utimes(path, new Date(), new Date(Date.now() + 5_000));
  assert.deepEqual(await texts(path), ["short"]);
});

test("around: messages before, at and after a time", () => {
  const said = [1, 2, 3, 3, 4, 5].map((at, index) => ({ at, index }));
  assert.deepEqual(around(said, 3, 1), { before: [said[1]], self: [said[2], said[3]], after: [said[4]] });
  assert.deepEqual(around(said, 2.5, 2), { before: [said[0], said[1]], self: [], after: [said[2], said[3]] });
  assert.deepEqual(around(said, 9, 2), { before: [said[4], said[5]], self: [], after: [] });
  assert.deepEqual(around(said, 0, 2), { before: [], self: [], after: [said[0], said[1]] });
  // A prompt queued while the agent worked is written after the later reply.
  const queuedLast = [1, 3, 2].map((at, index) => ({ at, index }));
  assert.deepEqual(around(queuedLast, 2, 1), { before: [queuedLast[1]], self: [queuedLast[2]], after: [] });
});

test("search: every term in one message, any case, newest first", async () => {
  const path = await record([
    ask("jenkins deploy"),
    answer("deploy only"),
    ask("Jenkins deploy 2"),
    answer("JENKINS deploy 3"),
    ask("deploy, jenkins 4"),
    answer("other"),
  ]);
  const hits = await findTalk(path, matching("deploy jenkins"), readClaude, 3);
  assert.deepEqual(
    hits.map((hit) => [hit.who, hit.parts.join("")]),
    [
      ["ask", "deploy, jenkins 4"],
      ["answer", "JENKINS deploy 3"],
      ["ask", "Jenkins deploy 2"],
    ],
  );
  assert.deepEqual(hits[1]?.parts, ["", "JENKINS", " ", "deploy", " 3"]);
  assert.ok((hits[0]?.at ?? 0) > (hits[1]?.at ?? 0));
});

test("search: OR takes either term, - leaves messages out", async () => {
  const path = await record([ask("ci on jenkins"), ask("ci on github"), ask("ci by hand"), ask("ci on jenkins, dry run")]);
  // The second group has the longer words, so lines are picked by "jenkins" or "github".
  assert.deepEqual(await found(path, "ci jenkins OR github", { limit: 10 }), ["ask ci on jenkins, dry run", "ask ci on github", "ask ci on jenkins"]);
  assert.deepEqual(await found(path, "ci -jenkins", { limit: 10 }), ["ask ci by hand", "ask ci on github"]);
  assert.deepEqual(await found(path, 'jenkins -"DRY RUN"', { limit: 10 }), ["ask ci on jenkins"]);
  const marks = await findTalk(await record([answer("deploys and deploy")]), matching("deploy deploys"), readClaude, 1);
  assert.deepEqual(marks[0]?.parts, ["", "deploys", " and ", "deploy", ""]);
});

test("search: a quoted phrase matches its words together, in order", async () => {
  const path = await record([ask("release the notes"), ask("Release\nnotes are ready"), ask("**release** notes")]);
  assert.deepEqual(await found(path, '"release notes"'), ["ask release notes", "ask Release notes are ready"]);
});

test("search: case is ignored outside A to Z too", async () => {
  const path = await record([ask("Äpfel essen"), answer("Привет мир"), ask("CAFÉ open")]);
  for (const query of ["äpfel", "ÄPFEL", "привет", "ПРИВЕТ", "café"]) assert.equal((await found(path, query)).length, 1, query);
  // Letters that upper case does not reach from lower case: dotted İ, capital ẞ and the Kelvin sign.
  // A word-final "Σ" lowers to "ς", and "İ" can also be written as "I" and a combining dot.
  const odd = await record([ask("İstanbul trip"), ask("STRAẞE frei"), ask("\u212Aelvin scale"), ask("ΟΔΟΣ καλή"), ask("I\u0307zmir")]);
  for (const query of ["İstanbul", "straße", "STRAẞE", "kelvin", "ΟΔΟΣ", "οδος", "İzmir"]) assert.equal((await found(odd, query)).length, 1, query);
  // "İ" lowers to "i̇", which holds "i", so "ali" finds it, and the marks cover these letters too.
  const hits = await findTalk(await record([ask("ALİ, STRAẞE \u212Aelvin")]), matching("ali straße kelvin"), readClaude, 3);
  assert.deepEqual(hits.map((hit) => hit.parts), [["", "ALİ", ", ", "STRAẞE", " ", "\u212Aelvin", ""]]);
});

test("search: prompts only, answers only", async () => {
  const path = await record([ask("probe ask"), answer("probe answer")]);
  assert.deepEqual(await found(path, "probe", { who: "ask" }), ["ask probe ask"]);
  assert.deepEqual(await found(path, "probe", { who: "answer" }), ["answer probe answer"]);
});

test("search: messages before the period start are left out", async () => {
  const path = await record([ask("probe old"), ask("probe middle"), ask("probe new")]);
  const middle = Date.UTC(2026, 11, 3, 0, minute - 1);
  assert.deepEqual(await found(path, "probe", { since: middle }), ["ask probe new", "ask probe middle"]);
});

test("search: symbols match as written", async () => {
  const path = await record([ask("'a' (b*c) [d] \\e $f"), answer("a b c d e f")]);
  for (const word of ["'a'", "(b*c)", "[d]", "\\e", "$f"]) assert.equal((await found(path, word)).length, 1, word);
});

test("search: words only in tool results do not match", async () => {
  assert.deepEqual(await found(await record([ask("prompt"), toolResult("secretword"), answer("reply")]), "secretword"), []);
});

test("claude: tool output", async () => {
  const image = { type: "image", source: { type: "base64", data: "AAAA" } };
  const listed = {
    type: "user",
    timestamp: stamp(),
    message: { role: "user", content: [{ tool_use_id: "t2", type: "tool_result", content: [{ type: "text", text: "probe listed" }, image] }] },
  };
  const path = await record([ask("probe ask"), toolResult("probe exit code 1"), listed, { ...toolResult("probe sidechain"), isSidechain: true }, answer("probe reply")]);
  assert.deepEqual(await outputs(path, "probe", readClaudeOutput), ["output probe listed", "output probe exit code 1"]);
});

test("excerpts are one line and start a little before the match", async () => {
  const markdown = "## Result\n\n| Item | Value |\n|---|---|\n| **Count** | `12` |\n\n- See the [doc](https://example.com)";
  const path = await record([answer(markdown), answer(`${"before ".repeat(30)}needle ${"after ".repeat(300)}`)]);
  assert.deepEqual(await found(path, "count"), ["answer Result Item Value Count 12 - See the doc"]);
  const [long = ""] = await found(path, "needle");
  assert.match(long, /^answer ….{1,30}needle after/);
  assert.ok(long.length < 400);
});

test("search: stops at the limit", async () => {
  const path = await record([1, 2, 3, 4, 5].map((n) => ask(`deploy ${n}`)));
  assert.deepEqual(await found(path, "deploy", { limit: 4 }), ["ask deploy 5", "ask deploy 4", "ask deploy 3", "ask deploy 2"]);
});

/** Kimi Code CLI 2.8.1 lines. */
const kimiAsk = (text: string, origin: object = { kind: "user" }) => ({
  type: "context.append_message",
  agentId: "main",
  message: { role: "user", content: [{ type: "text", text }], toolCalls: [], id: "msg_1", origin },
  time: time(),
});
const kimiPart = (type: string, body: object) => ({
  type: "context.append_loop_event",
  agentId: "main",
  event: { type: "content.part", uuid: "u1", turnId: "0", step: 1, part: { type, ...body } },
  time: time(),
});
const kimiTool = (output: string) => ({
  type: "context.append_loop_event",
  agentId: "main",
  event: { type: "tool.result", toolCallId: "t1", result: { output } },
  time: time(),
});

test("kimi: prompts people typed and answer text only", async () => {
  const path = await record([
    kimiAsk("probe results"),
    kimiAsk("probe sent while busy", { kind: "user", inTurn: true }),
    kimiAsk("<system-reminder>\nprobe todo\n</system-reminder>", { kind: "injection", variant: "todo_list_reminder" }),
    kimiAsk("probe task done", { kind: "task", taskId: "bash-1" }),
    kimiPart("think", { think: "probe thinking" }),
    kimiTool("probe tool result"),
    kimiPart("text", { text: "**probe** count is `12`" }),
  ]);
  assert.deepEqual(await found(path, "probe", { read: readKimi }), ["answer probe count is 12", "ask probe sent while busy", "ask probe results"]);
});

test("kimi: tool output", async () => {
  const path = await record([kimiAsk("probe ask"), kimiTool("probe tool result"), kimiPart("text", { text: "probe answer" })]);
  assert.deepEqual(await outputs(path, "probe", readKimiOutput), ["output probe tool result"]);
});

test("kimi: Paseo notices are dropped, other agents' prompts kept", async () => {
  const mark = (kind: string, text: string) => `${text}\n\n<paseo-message kind="${kind}" message-id="m1" source-agent-id="a1" length="${text.length}"/>`;
  const path = await record([kimiAsk(mark("agent-notification", "Agent a1 probe finished.")), kimiAsk(mark("agent-message", "probe this"))]);
  assert.deepEqual(await found(path, "probe", { read: readKimi }), ["ask probe this"]);
});

test("kimi: other formats and half-written lines are skipped", () => {
  assert.equal(readKimi(Buffer.from(JSON.stringify(ask("claude line")))), null);
  assert.equal(readKimi(Buffer.from(JSON.stringify(kimiPart("text", { text: "half" })).slice(0, -10))), null);
});

/** Codex lines. The older format writes `user_message` and `agent_message`, the newer one `item_completed`. Both are seen in 0.147. */
const codexEvent = (payload: object) => ({ timestamp: stamp(), type: "event_msg", payload });
const codexItem = (item: object) => codexEvent({ type: "item_completed", thread_id: "t1", turn_id: "u1", item });
const codexResponse = (role: string, text: string) => ({
  timestamp: stamp(),
  type: "response_item",
  payload: { type: "message", role, content: [{ type: role === "assistant" ? "output_text" : "input_text", text }] },
});

test("codex: prompts and answers in both formats", async () => {
  const path = await record([
    codexResponse("user", "# AGENTS.md instructions probe"),
    codexEvent({ type: "user_message", message: "probe old prompt", images: [] }),
    codexResponse("assistant", "probe old answer"),
    codexEvent({ type: "agent_message", message: "probe old answer", phase: "final_answer" }),
    codexItem({ type: "UserMessage", id: "m1", content: [{ type: "text", text: "probe new prompt", text_elements: [] }] }),
    codexItem({ type: "Reasoning", id: "r1", summary_text: ["probe reasoning"] }),
    codexItem({ type: "CommandExecution", id: "c1", command: ["probe"], aggregated_output: "probe output" }),
    codexItem({ type: "AgentMessage", id: "m2", content: [{ type: "Text", text: "probe **new** answer" }], phase: "final_answer" }),
  ]);
  assert.deepEqual(await found(path, "probe", { read: readCodex, limit: 10 }), [
    "answer probe new answer",
    "ask probe new prompt",
    "answer probe old answer",
    "ask probe old prompt",
  ]);
});

test("codex: tool output in both formats", async () => {
  const result = (type: string, output: unknown) => ({ timestamp: stamp(), type: "response_item", payload: { type, call_id: "c1", output } });
  const path = await record([
    result("function_call_output", "probe exited with code 2"),
    result("custom_tool_call_output", [{ type: "input_text", text: "probe script output" }]),
    codexItem({ type: "CommandExecution", id: "c1", command: ["ls"], aggregated_output: "probe listing", exit_code: 0 }),
    codexItem({ type: "McpToolCall", id: "m1", server: "s", tool: "t", result: { content: [{ type: "text", text: "probe mcp result" }] } }),
    codexItem({ type: "McpToolCall", id: "m2", server: "s", tool: "t", result: null }),
    codexEvent({ type: "user_message", message: "probe prompt" }),
  ]);
  assert.deepEqual(await outputs(path, "probe", readCodexOutput), [
    "output probe mcp result",
    "output probe listing",
    "output probe script output",
    "output probe exited with code 2",
  ]);
});

test("codex: folder, subagent mark and thread names", async () => {
  const meta = (source: unknown) => ({
    timestamp: stamp(),
    type: "session_meta",
    payload: { id: "s1", cwd: "/Users/me/repo", source, base_instructions: { text: "x".repeat(20_000) } },
  });
  assert.deepEqual(await aboutCodex(await record([meta("cli"), codexEvent({ type: "user_message", message: "hi" })])), {
    folder: "/Users/me/repo",
    subagent: false,
  });
  assert.deepEqual(await aboutCodex(await record([meta({ subagent: "review" })])), { folder: "/Users/me/repo", subagent: true });
  const index = await record([
    { id: "a", thread_name: "First name", updated_at: "2026-12-01T00:00:00Z" },
    { id: "b", thread_name: "Other", updated_at: "2026-12-01T00:00:00Z" },
    { id: "a", thread_name: "Renamed", updated_at: "2026-12-02T00:00:00Z" },
  ]);
  assert.deepEqual(
    [...(await codexTitles(index))],
    [
      ["a", "Renamed"],
      ["b", "Other"],
    ],
  );
  assert.equal((await codexTitles(join(folder, "missing.jsonl"))).size, 0);
});

test("claude: folder and title, a title a person set wins over the AI title", async () => {
  const line = (patch: object) => ({ ...ask("prompt"), cwd: "/Users/me/my folder", ...patch });
  const named = (title: string) => ({ type: "custom-title", customTitle: title, sessionId: "s1" });
  const titled = (title: string) => ({ type: "ai-title", aiTitle: title, sessionId: "s1" });
  assert.deepEqual(await aboutClaude(await record([line({}), named("Old name"), named("Set name"), titled("AI title"), answer("reply")])), {
    folder: "/Users/me/my folder",
    title: "Set name",
  });
  // The first chunk holds only the last line, so the title is found in the second one.
  const last = line({});
  assert.deepEqual(await aboutClaude(await record([titled("AI title"), last]), JSON.stringify(last).length + 10), { folder: "/Users/me/my folder", title: "AI title" });
  assert.deepEqual(await aboutClaude(await record([answer("reply")])), { folder: "", title: "" });
});

test("kimi: folder and title from the session state", async () => {
  const session = join(folder, "wd_1", "session_1");
  await mkdir(join(session, "agents", "main"), { recursive: true });
  const wire = join(session, "agents", "main", "wire.jsonl");
  await writeFile(wire, "");
  assert.deepEqual(await aboutKimi(wire), { folder: "", title: "" });
  await writeFile(join(session, "state.json"), JSON.stringify({ cwd: "/Users/me/repo", title: "", lastPrompt: "fix\n the   build" }));
  assert.deepEqual(await aboutKimi(wire), { folder: "/Users/me/repo", title: "fix the build" });
});
