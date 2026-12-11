Conversation search finds what you and your agents wrote before. It searches the prompts and replies of Claude Code, Codex and Kimi Code conversations on a Paseo host: Paseo agents in current and archived workspaces, and sessions of those tools started in a terminal outside Paseo.

Use it to:

- Find an earlier answer, such as the reply that explained how a retry bug was fixed last week.
- Pick up a terminal session again from a word you remember in it.
- Attach an earlier prompt or reply to a new prompt.
- Let an agent look up earlier work by itself.

## Search

1. Press **Conversation search** at the top of the sidebar.
2. Type a word, such as `retry`, and press Enter.
3. Press a result's title to open that conversation. For a terminal conversation, this copies the command that resumes it.

A message matches when it contains every word you type, in any order. Case does not matter, and a word also matches inside a longer word, so `retry` also finds "retrying" and "retryable".

| You type | Finds messages that |
| --- | --- |
| `retry backoff` | contain both retry and backoff |
| `"retry backoff"` | contain the two words together, in this order |
| `retry OR timeout` | contain either word. Write `OR` in capitals. |
| `retry -login` | contain retry but not login |

`-` leaves out single messages, not whole conversations.

## Results

Results come in three sections:

- **Workspaces** and **Archived workspaces** group matches by Paseo workspace. Pressing a title opens the agent with the newest match.
- **Terminal conversations** are sessions that no Paseo agent owns. Pressing a title copies the command that resumes the session in its folder, such as `cd '/path/to/project' && claude --resume <id>`, so you can paste it in a terminal. **Import** appears when the matching Paseo provider is available. It adds the session as a Paseo agent in its folder and opens it.

Each result shows its three newest matches. Press a match to see the two messages before and after it, and press it again to hide them. When a result has more matches, **Show all matches** lists them, up to the newest 300. For a workspace, this covers all of its agents.

## Narrow the search

The rows under the search box narrow the results:

- **Tools**: turn Claude Code, Codex or Kimi on or off.
- **Period**: today, the past 7 days or the past 30 days.
- **Messages**: prompts only or replies only. **Include tool output** also searches what commands and tools returned, such as error messages. It works with **Prompts and replies** only.
- **Folder**: pick one of the folders with the most results to search only it and the folders below it. The row appears when results come from more than one folder. A workspace tab does not show it, because the tab already searches one folder.

## Other places to search

- **Command Center**: press ⌘K and choose **Conversation search**.
- **A workspace tab**: in a workspace, choose **Conversation search** in the new tab menu (+), or **Search this workspace's conversations** in the Command Center. The tab opens beside the agents and finds only conversations that ran in the workspace folder or below it, from any workspace or terminal, not only this workspace's agents.
- **The message box**: type `/search retry` in any agent's message box and press Enter. The search screen opens with that word, and nothing is sent to the agent. The command does not run while the message box holds an attachment.
- **Attachments**: in the message box, press + and choose **Attach past message**, find a prompt or reply by its words and pick it. The agent receives the message text with its conversation title, folder and time. The text comes as one line, without line breaks and Markdown marks such as code fences and link addresses.

## Agent tools

Every Paseo agent on the host gets two tools, so you can ask about earlier work as you would ask a colleague. For example, to the prompt "How did we change the webhook retry delays last week? Look it up.", an agent can search the other conversations, read the match, and answer from it.

- `search_past_conversations` finds matching prompts and replies in the other conversations on the host. It takes the same search words as the screen, and can narrow by a number of days, by folder, and to prompts or replies. It does not search tool output.
- `read_past_conversation` reads one of those messages with the messages around it, each as one line cut to 8,000 characters.

## Setup

The plugin needs Paseo 0.18.2 or later, on a macOS host. There are no settings. It reads the conversation files that these tools write on the host:

- Claude Code: `~/.claude/projects`, or `$CLAUDE_CONFIG_DIR/projects`
- Codex: `~/.codex/sessions`, `~/.codex/archived_sessions` and `~/.codex/session_index.jsonl`, or the same paths under `$CODEX_HOME`
- Kimi Code CLI: `~/.kimi-code/sessions`

It was checked against Claude Code 2.1.296 to 2.1.337, Codex 0.119 to 0.170 and Kimi Code CLI 2.8. A tool that changes its file format can stop matching until the plugin is updated.

After the plugin is installed, or updated with changed agent tools, each open agent session restarts once before its next prompt so it gets the tools. Paseo waits until the agent is idle.

## Data access

The plugin only reads conversation files. It does not change or delete them, and it does not send anything over the network itself. Messages leave the host in three ways:

- What the search screen and the attachment picker show goes to the Paseo app that asked for it: excerpts of matching messages, and of tool output when **Include tool output** is on, the messages around a match that you open (up to 2,000 characters each), and the text of each message the attachment picker lists. When that app connects to the host through the Paseo relay, this travels to that device.
- When an agent calls one of the agent tools, the matching excerpts and the messages it reads (up to 8,000 characters each) go to that agent's model provider, as any tool result does. They can come from any conversation on the host, also from other projects. Agents search prompts and replies only. They do not search tool output, where command results such as printed tokens often end up.
- An attached message goes to the agent's model provider with the prompt. The attachment links to the conversation record on the host as a `file://` address.

The plugin asks the daemon which providers are available, and runs the Paseo command line tool on the host (`paseo import`) when you press Import.

Prompts and replies read once stay in memory until the plugin stops, so later searches read only what was added to each file. Each search also reads the titles of matching terminal conversations: about the last 8 MB of a Claude Code record, the first line of a Codex record and the state file of a Kimi session. When Codex is on, each search also reads the whole Codex title index (`session_index.jsonl`). Tool output is read from the files at each search and is not kept. Thinking, subagent conversations and notices that Paseo or a tool adds to prompts are not searched.

## Limits

- The first search after the plugin starts reads each conversation file changed in the chosen period, so on a host with several gigabytes of history it can take several seconds. A search that includes tool output reads the files each time.
- Memory grows with the history read. 16,000 messages took about 11 MB.
- A Claude Code terminal conversation whose title is written only early in a long file shows its folder name, and one renamed early can show its generated title.
- The period filter assumes messages in a file are in time order.
- A Markdown link keeps only its text, so a word that appears only in its address does not match. Italic and strikethrough marks stay, so a quoted phrase across them does not match.
- Gemini CLI and other tools are not supported yet, and neither are Paseo agents that run on other providers.
