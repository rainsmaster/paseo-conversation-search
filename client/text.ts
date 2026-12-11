import { defineTranslations } from "@getpaseo/plugin/client";

const en = {
  title: "Conversation search",
  search: "Search",
  input: "Search conversations",
  placeholder: 'Words, "exact phrase", a OR b, -word',
  searching: "Searching conversations",
  intro:
    "Finds prompts and replies in Claude Code, Codex and Kimi Code conversations on this host: Paseo agents, archived workspaces and sessions started in a terminal. A message matches when it holds every word. Put OR between two words to take either, and - before a word to leave out messages that hold it. Pressing a match shows the messages around it. Pressing a terminal conversation copies the command that resumes it.",
  introFolder: "Finds prompts and replies in conversations that ran in {{folder}} or below it.",
  none: "No conversation has a matching message.",
  failed: "Search failed. {{error}}",
  filters: { tools: "Tools", period: "Period", who: "Messages", folder: "Folder" },
  period: { any: "Any time", day: "Today", week: "Past 7 days", month: "Past 30 days" },
  who: { all: "Prompts and replies", ask: "Prompts only", answer: "Replies only" },
  output: "Include tool output",
  anyFolder: "Any folder",
  sections: { workspaces: "Workspaces", archived: "Archived workspaces", cli: "Terminal conversations" },
  speaker: { ask: "Prompt", answer: "Reply", output: "Output" },
  around: "Show the messages around it",
  aroundFailed: "Could not load the messages around it. {{error}}",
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
  panelCommand: "Search this workspace's conversations",
  slash: { description: "Search past conversations", hint: "[words]" },
  attach: { title: "past message", picker: "Attach a past message", placeholder: "Search prompts and replies" },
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
      placeholder: '낱말, "구절 그대로", a OR b, -뺄 낱말',
      searching: "대화 기록에서 찾는 중입니다",
      intro:
        "이 호스트의 Claude Code, Codex, Kimi Code 대화에서 지시와 답변을 찾습니다. Paseo 에이전트, 보관한 워크스페이스, 터미널에서 연 대화를 함께 찾습니다. 낱말이 모두 든 글을 찾습니다. 두 낱말 사이에 OR 를 넣으면 둘 중 하나가 든 글을, 낱말 앞에 - 를 붙이면 그 낱말이 든 글을 뺀 결과를 찾습니다. 맞은 글을 누르면 그 앞뒤 글을 보여 줍니다. 터미널 대화를 누르면 이어 가는 명령을 복사합니다.",
      introFolder: "{{folder}} 와 그 아래 폴더에서 연 대화에서 지시와 답변을 찾습니다.",
      none: "맞는 글이 있는 대화가 없습니다.",
      failed: "찾지 못했습니다. {{error}}",
      filters: { tools: "도구", period: "기간", who: "글", folder: "폴더" },
      period: { any: "전체 기간", day: "오늘", week: "최근 7일", month: "최근 30일" },
      who: { all: "지시와 답변", ask: "지시만", answer: "답변만" },
      output: "도구 출력 포함",
      anyFolder: "전체 폴더",
      sections: { workspaces: "워크스페이스", archived: "보관한 워크스페이스", cli: "터미널 대화" },
      speaker: { ask: "지시", answer: "답변", output: "출력" },
      around: "앞뒤 글 보기",
      aroundFailed: "앞뒤 글을 불러오지 못했습니다. {{error}}",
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
      panelCommand: "이 워크스페이스의 대화 검색",
      slash: { description: "지난 대화 검색", hint: "[낱말]" },
      attach: { title: "지난 대화의 글", picker: "지난 대화의 글 첨부", placeholder: "지시와 답변에서 찾기" },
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
      placeholder: '词语、"完整短语"、a OR b、-排除的词',
      searching: "正在搜索对话",
      intro:
        "在此主机的 Claude Code、Codex 和 Kimi Code 对话中查找提示和回复：Paseo 智能体、已归档的工作区，以及在终端中启动的会话。消息须包含所有词语。在两个词语之间加 OR 可匹配其中任意一个，在词语前加 - 可排除包含该词语的消息。点击匹配的消息会显示其前后的消息。点击终端对话会复制恢复该对话的命令。",
      introFolder: "在 {{folder}} 及其子文件夹中启动的对话里查找提示和回复。",
      none: "没有对话包含匹配的消息。",
      failed: "搜索失败。{{error}}",
      filters: { tools: "工具", period: "时间", who: "消息", folder: "文件夹" },
      period: { any: "全部时间", day: "今天", week: "最近 7 天", month: "最近 30 天" },
      who: { all: "提示和回复", ask: "仅提示", answer: "仅回复" },
      output: "包括工具输出",
      anyFolder: "全部文件夹",
      sections: { workspaces: "工作区", archived: "已归档的工作区", cli: "终端对话" },
      speaker: { ask: "提示", answer: "回复", output: "输出" },
      around: "显示前后的消息",
      aroundFailed: "无法加载前后的消息。{{error}}",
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
      panelCommand: "搜索此工作区的对话",
      slash: { description: "搜索以往的对话", hint: "[词语]" },
      attach: { title: "以往的消息", picker: "附加以往的消息", placeholder: "搜索提示和回复" },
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
