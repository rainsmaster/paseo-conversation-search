import type { PluginClientContext, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { paramsOf } from "./client/params.ts";
import { SearchScreen } from "./client/search-screen.tsx";
import { messages } from "./client/text.ts";

const ICON = "TextSearch";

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
  client.addCommandCenterItem({
    id: "search",
    title,
    icon: ICON,
    keywords: ["search", "find", "conversation", "chat", "history", "transcript", "messages", "claude", "codex", "kimi", "대화기록", "채팅기록", "对话记录", "聊天记录", "历史记录"],
    context: "global",
    onSelect: () => open(),
  });
  return () => {};
}
