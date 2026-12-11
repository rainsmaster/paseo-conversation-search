# Conversation search for Paseo

[한국어](README.ko.md)

A [Paseo](https://paseo.sh) plugin that finds what you and your agents wrote before. It searches the prompts and replies of Claude Code, Codex and Kimi Code conversations on a host: Paseo agents in current and archived workspaces, and sessions started in a terminal.

![Find a past conversation](assets/screenshot-en-01.png)

## Install

Plugins must be enabled on the daemon (Settings → Plugins). Then, in Paseo, open Settings → Plugins → Browse and search for "Conversation search", or run:

```sh
paseo plugin add rainsmaster/conversation-search
```

That installs the reviewed version from the Paseo plugin registry. To install the latest commit on GitHub instead, run `paseo plugin add git:rainsmaster/paseo-conversation-search`.

Requires Paseo 0.18.2 or later on macOS.

## Quick start

1. Press **Conversation search** at the top of the sidebar.
2. Type a word, such as `retry`, and press Enter.
3. Press a result's title to open that conversation, or for a terminal conversation, to copy the command that resumes it. Press a matching message to see the messages around it.

| You type | Finds messages that |
| --- | --- |
| `retry backoff` | contain both words, in any order |
| `"retry backoff"` | contain the two words together, in this order |
| `retry OR timeout` | contain either word (`OR` in capitals) |
| `retry -login` | contain retry but not login |

## Features

- **Search screen**: results grouped by Paseo workspace, with archived workspaces and terminal conversations in their own sections. Case does not matter, and a word also matches inside a longer word.
- **Messages around a match**: press a match to see the two messages before and after it. When a result has more than three matches, **Show all matches** lists up to the newest 300.
- **Filters**: tool, period (today, past 7 days, past 30 days), prompts only or replies only, and folder. **Include tool output** also searches what commands and tools returned.
- **Terminal conversations**: press the title to copy the command that resumes the session, or press **Import**, shown when the matching Paseo provider is available, to open it as a Paseo agent.
- **Workspace tab**: **Conversation search** in a workspace's new tab menu (+) searches only conversations that ran in that workspace's folder or below it, from any workspace or terminal.
- **`/search` in the message box**: `/search retry` opens the search screen with that word. Nothing is sent to the agent.
- **Attachments**: + in the message box, then **Attach past message**, attaches an earlier prompt or reply to a new prompt.
- **Agent tools**: every Paseo agent gets `search_past_conversations` and `read_past_conversation`, so you can ask "How did we change the webhook retry delays last week? Look it up." Agents search prompts and replies, not tool output.
- English, Korean and Simplified Chinese, following Paseo's language setting.

Screenshots with notes: [search words](assets/screenshot-en-02.png), [messages around a match](assets/screenshot-en-03.png), [filters](assets/screenshot-en-04.png), [terminal conversations](assets/screenshot-en-05.png), [workspace tab](assets/screenshot-en-06.png), [`/search`](assets/screenshot-en-07.png), [attachments](assets/screenshot-en-08.png), [agent tools](assets/screenshot-en-09.png).

## What it reads

| Tool | Files |
| --- | --- |
| Claude Code | `~/.claude/projects/*/*.jsonl` (or `$CLAUDE_CONFIG_DIR/projects/*/*.jsonl`) |
| Codex | `~/.codex/sessions/**/rollout-*.jsonl`, `~/.codex/archived_sessions`, `~/.codex/session_index.jsonl` (or `$CODEX_HOME`) |
| Kimi Code CLI | `~/.kimi-code/sessions/*/session_*/agents/main/wire.jsonl` and `state.json` |

Files are only read. Prompts and replies stay in memory until the plugin stops, and a file is read again only from where it grew, or whole if it changed in another way. Each search also reads the titles of matching terminal conversations. Tool output is not kept: a search that includes it scans the records from the end and parses only lines that contain a search word. Thinking, subagent conversations and notices that Paseo or a tool adds to prompts are skipped.

Excerpts, the messages around a match that you open, and the messages the attachment picker lists go to the Paseo app that searched. Messages that an agent finds with the agent tools, and messages attached to a prompt, go to that agent's model provider. An attachment links to its conversation record as a `file://` address. After the plugin is installed, or updated with changed agent tools, each open agent session restarts once before its next prompt, after it is idle, to get the tools.

The plugin asks the daemon which providers are available to decide which terminal conversations can be imported, and runs `paseo import <id> --provider <tool> --cwd <folder>` when you press Import.

Checked against Claude Code 2.1.296 to 2.1.337, Codex 0.119 to 0.170 (both of its record formats) and Kimi Code CLI 2.8. [OVERVIEW.md](OVERVIEW.md) has the full guide and limits.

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
| `server/search.ts` | Finding record files, grouping by workspace, show all, messages around a match, attachments, import |
| `server/tools.ts` | The agent tools |
| `shared/rpc.ts` | RPC contracts |
| `client/search-screen.tsx` | The search screen and the workspace tab |
| `client/text.ts` | Translations and date labels |

## License

MIT
