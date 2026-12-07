Conversation search finds prompts and replies in Claude Code, Codex and Kimi Code conversations on a Paseo host. It covers Paseo agents in current and archived workspaces, and sessions of those tools started in a terminal outside Paseo.

Open it from **Conversation search** at the top of the sidebar, or from the Command Center (⌘K). Type words and press Search. A message matches when it contains every word, ignoring case, also inside longer words. Put a phrase in double quotes to match its words together, in order.

## Results

Results come in three sections:

- **Workspaces** and **Archived workspaces** group matches by Paseo workspace. Pressing a result opens the agent with the newest match.
- **Terminal conversations** lists sessions that no Paseo agent owns. Pressing one copies the shell command that resumes it, such as `claude --resume <id>`, with a `cd` into its folder.
- **Import** appears on a terminal conversation when the matching Paseo provider is available. It adds the session as a Paseo agent in its folder and opens it.

Each result shows its three newest matches. **Show all matches** loads every match, up to the newest 300.

Filters narrow a search by tool, by period (today, past 7 days, past 30 days) and to prompts only or replies only.

## Setup

The plugin needs Paseo 0.18.2 or later, on a macOS host. It reads the conversation files that these tools write on the host:

- Claude Code: `~/.claude/projects`, or `$CLAUDE_CONFIG_DIR/projects`
- Codex: `~/.codex/sessions`, `~/.codex/archived_sessions` and `~/.codex/session_index.jsonl`, or the same paths under `$CODEX_HOME`
- Kimi Code CLI: `~/.kimi-code/sessions`

It was checked against Claude Code 2.1.296 to 2.1.337, Codex 0.119 to 0.170 and Kimi Code CLI 2.8. A tool that changes its file format can stop matching until the plugin is updated. There are no settings.

## Data access

The plugin only reads conversation files. It does not change or delete them, and it does not send anything over the network. Search results, with excerpts of matching messages, go to the Paseo app that asked for them. When that app connects to the host through the Paseo relay, the excerpts travel to that device.

It asks the daemon which providers are available, and runs the Paseo command line tool on the host (`paseo import`) when you press Import.

Tool output, thinking, subagent conversations and notices that Paseo or a tool adds to prompts are not searched.

## Limits

- Every search reads each conversation file changed in the chosen period, so on a host with several gigabytes of history it can take a few seconds.
- A Claude Code terminal conversation whose title is written only early in a long file shows its folder name, and one renamed early can show its generated title.
- The period filter assumes messages in a file are in time order.
- A Markdown link keeps only its text, so a word that appears only in its address does not match. Italic and strikethrough marks stay, so a quoted phrase across them does not match.
- Gemini CLI and other tools are not supported yet, and neither are Paseo agents that run on other providers.
