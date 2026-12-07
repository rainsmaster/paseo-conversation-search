# Conversation search for Paseo

[한국어](README.ko.md)

A [Paseo](https://paseo.sh) plugin that searches prompts and replies in Claude Code, Codex and Kimi Code conversations on a host: Paseo agents in current and archived workspaces, and sessions started in a terminal.

![Search results for "retry"](assets/screenshot-en.png)

## Features

- Words match in any order, ignoring case, also inside longer words. A `"quoted phrase"` matches its words together, in order. Bold, inline code, heading, quote and table marks are removed before matching, and a Markdown link keeps only its text.
- Filters for tool, period (today, past 7 days, past 30 days) and prompts only or replies only.
- Results grouped by Paseo workspace, with archived workspaces in their own section. Pressing one opens the agent.
- Terminal conversations copy their resume command when pressed, and can be imported as Paseo agents.
- Opens from the sidebar and from the Command Center (⌘K).
- English, Korean and Simplified Chinese, following Paseo's language setting.

## Install

Plugins must be enabled on the daemon (Settings → Plugins). Then run:

```sh
paseo plugin add git:rainsmaster/paseo-conversation-search
```

Requires Paseo 0.18.2 or later on macOS.

## What it reads

| Tool | Files |
| --- | --- |
| Claude Code | `~/.claude/projects/*/*.jsonl` (or `$CLAUDE_CONFIG_DIR/projects/*/*.jsonl`) |
| Codex | `~/.codex/sessions/**/rollout-*.jsonl`, `~/.codex/archived_sessions`, `~/.codex/session_index.jsonl` (or `$CODEX_HOME`) |
| Kimi Code CLI | `~/.kimi-code/sessions/*/session_*/agents/main/wire.jsonl` and `state.json` |

Files are only read. Records are scanned from the end in 4 MB chunks, and only lines that contain the longest search word are parsed, so files of hundreds of megabytes stay fast. Tool output, thinking, subagent conversations and notices that Paseo or a tool adds to prompts are skipped.

The plugin asks the daemon which providers are available to decide which terminal conversations can be imported, and runs `paseo import <id> --provider <tool> --cwd <folder>` when you press Import.

Checked against Claude Code 2.1.296 to 2.1.337, Codex 0.119 to 0.170 (both of its record formats) and Kimi Code CLI 2.8.

## Development

```sh
git clone https://github.com/rainsmaster/paseo-conversation-search.git
cd paseo-conversation-search
npm install
npm run typecheck
npm test
paseo plugin install "$PWD"
paseo plugin reload conversation-search   # after each change
```

| Path | Contents |
| --- | --- |
| `server/records.ts` | Readers for each tool's record format, the query matcher and the scanner |
| `server/search.ts` | Finding record files, grouping by workspace, show all, import |
| `shared/rpc.ts` | RPC contracts |
| `client/search-screen.tsx` | The search screen |
| `client/text.ts` | Translations and date labels |

## License

MIT
