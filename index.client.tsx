import { defineAttachmentSource } from "@getpaseo/plugin";
import type { PluginClientContext, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { paramsOf } from "./client/params.ts";
import { SearchPanel, SearchScreen } from "./client/search-screen.tsx";
import { messages } from "./client/text.ts";
import { attachableMessages } from "./shared/rpc.ts";

const ICON = "TextSearch";
const KEYWORDS = ["search", "find", "conversation", "chat", "history", "transcript", "messages", "claude", "codex", "kimi", "대화기록", "채팅기록", "对话记录", "聊天记录", "历史记录"];

function SearchItem({ currentScreen, openScreen }: PluginSidebarItemProps) {
  return <SidebarRow icon={ICON} active={currentScreen?.screenId === "search"} onPress={() => openScreen({ screenId: "search" })} />;
}

export default function contribute(client: PluginClientContext) {
  const title = messages.message("title");
  const open = (params = {}) => client.openScreen({ screenId: "search", params });
  client.addScreen({
    id: "search",
    title,
    Component: (props) => <SearchScreen {...props} openSearch={(search) => open(paramsOf(search))} />,
  });
  client.addSidebarHeaderItem({ id: "search", title, Component: SearchItem });
  client.addCommandCenterItem({ id: "search", title, icon: ICON, keywords: KEYWORDS, context: "global", onSelect: () => open() });
  client.addWorkspacePanel({ id: "search", title, icon: ICON, Component: SearchPanel });
  client.addCommandCenterItem({
    id: "search-workspace",
    title: messages.message("panelCommand"),
    icon: ICON,
    keywords: KEYWORDS,
    context: "workspace",
    onSelect: ({ openPanel }) => openPanel("search"),
  });
  // `/search words` opens the search screen. Nothing is sent to the agent. A workspace command shows in the composer of
  // every agent and draft in a workspace, and a plugin can register a name only once.
  client.addSlashCommand({
    name: "search",
    description: messages.message("slash.description"),
    argumentHint: messages.message("slash.hint"),
    context: "workspace",
    onSubmit: ({ args, openScreen }) => openScreen({ screenId: "search", params: args ? { q: args } : {} }),
  });
  client.addAttachmentSource(
    defineAttachmentSource({
      id: "messages",
      title: messages.message("attach.title"),
      icon: ICON,
      pickerTitle: messages.message("attach.picker"),
      searchPlaceholder: messages.message("attach.placeholder"),
      search: attachableMessages,
    }),
  );
  return () => {};
}
