import { defineTranslations } from "@getpaseo/plugin/client";

const en = {
  title: "Conversation search",
  search: "Search",
  input: "Search conversations",
  placeholder: 'Words or "exact phrase"',
  searching: "Searching conversations",
  intro:
    "Finds prompts and replies in Claude Code, Codex and Kimi Code conversations on this host: Paseo agents, archived workspaces and sessions started in a terminal. Pressing a terminal conversation copies the command that resumes it.",
  none: "No conversation has a message with all the words.",
  failed: "Search failed. {{error}}",
  filters: { tools: "Tools", period: "Period", who: "Messages" },
  period: { any: "Any time", day: "Today", week: "Past 7 days", month: "Past 30 days" },
  who: { all: "Prompts and replies", ask: "Prompts only", answer: "Replies only" },
  sections: { workspaces: "Workspaces", archived: "Archived workspaces", cli: "Terminal conversations" },
  speaker: { ask: "Prompt", answer: "Reply" },
  open: "Open",
  copy: "Copy resume command",
  copied: "Copied the resume command. Paste it in a terminal.",
  copyFailed: "Could not copy the command. {{error}}",
  import: "Import",
  importing: "Importing",
  imported: "Imported as a Paseo agent.",
  importFailed: "Could not import. {{error}}",
  showAll: "Show all matches",
  loading: "Searching",
  collapse: "Collapse",
  cut: "Showing the newest 300",
  moreFailed: "Could not load more. {{error}}",
  errors: {
    "record-missing": "The conversation record is gone.",
    "folder-missing": "The conversation's folder no longer exists.",
    "folder-unknown": "The conversation record does not say which folder it ran in.",
    "cli-missing": "The Paseo command line tool was not found on the host.",
    "import-failed": "Paseo did not return the new agent.",
    "import-exited": "The Paseo command line tool stopped without saying why. The plugin log has its exit code or signal.",
    "import-timeout": "Import did not finish within 25 seconds. Check the agent list before trying again.",
  },
};

export const messages = defineTranslations({
  resources: {
    en,
    ko: {
      title: "대화 검색",
      search: "찾기",
      input: "대화 검색",
      placeholder: '낱말 또는 "구절 그대로"',
      searching: "대화 기록에서 찾는 중입니다",
      intro:
        "이 호스트의 Claude Code, Codex, Kimi Code 대화에서 지시와 답변을 찾습니다. Paseo 에이전트, 보관한 작업, 터미널에서 연 대화를 함께 찾습니다. 터미널 대화를 누르면 이어 가는 명령을 복사합니다.",
      none: "낱말이 모두 든 글이 있는 대화가 없습니다.",
      failed: "찾지 못했습니다. {{error}}",
      filters: { tools: "도구", period: "기간", who: "글" },
      period: { any: "전체 기간", day: "오늘", week: "최근 7일", month: "최근 30일" },
      who: { all: "지시와 답변", ask: "지시만", answer: "답변만" },
      sections: { workspaces: "작업", archived: "보관한 작업", cli: "터미널 대화" },
      speaker: { ask: "지시", answer: "답변" },
      open: "열기",
      copy: "이어 가는 명령 복사",
      copied: "이어 가는 명령을 복사했습니다. 터미널에 붙여 넣으세요.",
      copyFailed: "명령을 복사하지 못했습니다. {{error}}",
      import: "가져오기",
      importing: "가져오는 중",
      imported: "Paseo 에이전트로 가져왔습니다.",
      importFailed: "가져오지 못했습니다. {{error}}",
      showAll: "맞은 글 모두 보기",
      loading: "찾는 중",
      collapse: "접기",
      cut: "최근 300개만 보입니다",
      moreFailed: "더 찾지 못했습니다. {{error}}",
      errors: {
        "record-missing": "대화 기록이 없어졌습니다.",
        "folder-missing": "대화를 연 폴더가 없어졌습니다.",
        "folder-unknown": "대화 기록에 대화를 연 폴더가 적혀 있지 않습니다.",
        "cli-missing": "호스트에서 Paseo 명령 도구를 찾지 못했습니다.",
        "import-failed": "Paseo 가 새 에이전트를 알려 주지 않았습니다.",
        "import-exited": "Paseo 명령 도구가 이유를 알리지 않고 끝났습니다. 종료 코드나 신호는 플러그인 로그에 있습니다.",
        "import-timeout": "가져오기가 25초 안에 끝나지 않았습니다. 에이전트 목록을 확인한 뒤 다시 시도하세요.",
      },
    },
    "zh-CN": {
      title: "对话搜索",
      search: "搜索",
      input: "搜索对话",
      placeholder: '词语或"完整短语"',
      searching: "正在搜索对话",
      intro:
        "在此主机的 Claude Code、Codex 和 Kimi Code 对话中查找提示和回复：Paseo 智能体、已归档的工作区，以及在终端中启动的会话。点击终端对话会复制恢复该对话的命令。",
      none: "没有对话包含同时含有所有词语的消息。",
      failed: "搜索失败。{{error}}",
      filters: { tools: "工具", period: "时间", who: "消息" },
      period: { any: "全部时间", day: "今天", week: "最近 7 天", month: "最近 30 天" },
      who: { all: "提示和回复", ask: "仅提示", answer: "仅回复" },
      sections: { workspaces: "工作区", archived: "已归档的工作区", cli: "终端对话" },
      speaker: { ask: "提示", answer: "回复" },
      open: "打开",
      copy: "复制恢复命令",
      copied: "已复制恢复命令。请粘贴到终端。",
      copyFailed: "无法复制命令。{{error}}",
      import: "导入",
      importing: "正在导入",
      imported: "已导入为 Paseo 智能体。",
      importFailed: "无法导入。{{error}}",
      showAll: "显示所有匹配",
      loading: "正在搜索",
      collapse: "收起",
      cut: "仅显示最近 300 条",
      moreFailed: "无法加载更多。{{error}}",
      errors: {
        "record-missing": "对话记录已不存在。",
        "folder-missing": "对话所在的文件夹已不存在。",
        "folder-unknown": "对话记录中没有写明对话所在的文件夹。",
        "cli-missing": "在主机上找不到 Paseo 命令行工具。",
        "import-failed": "Paseo 未返回新的智能体。",
        "import-exited": "Paseo 命令行工具未说明原因就退出了。退出代码或信号见插件日志。",
        "import-timeout": "导入未在 25 秒内完成。请先查看智能体列表再重试。",
      },
    },
  },
});

export const TOOL_NAMES = { claude: "Claude Code", codex: "Codex", kimi: "Kimi" } as const;

/** Time today, otherwise the date, with the year only for other years. */
export function dateLabel(at: number, now: number, locale: string): string {
  const date = new Date(at);
  const today = new Date(now);
  const options: Intl.DateTimeFormatOptions =
    date.toDateString() === today.toDateString()
      ? { hour: "numeric", minute: "2-digit" }
      : { month: "short", day: "numeric", ...(date.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }) };
  try {
    return new Intl.DateTimeFormat(locale, options).format(date);
  } catch {
    // A locale the runtime does not know.
    return new Intl.DateTimeFormat(undefined, options).format(date);
  }
}

/** Message of an RPC error, translated when the server sent a known code. */
export function errorText(error: unknown, t: (key: `errors.${keyof typeof en.errors}`) => string): string {
  const { userMessage, message } = (error ?? {}) as Partial<Error & { userMessage: string }>;
  const text = (userMessage ?? message ?? String(error)).replace(/^Request failed: /, "").replace(/ requestType=\S+( code=\S+)?$/, "");
  return text in en.errors ? t(`errors.${text as keyof typeof en.errors}`) : text;
}
