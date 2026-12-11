# Paseo 대화 검색

[English](README.md)

나와 에이전트가 예전에 주고받은 글을 찾아 주는 [Paseo](https://paseo.sh) 플러그인입니다. 호스트에 있는 Claude Code, Codex, Kimi Code 대화의 지시와 답변을 찾으며, 지금 워크스페이스와 보관한 워크스페이스의 Paseo 에이전트, 터미널에서 연 대화를 함께 찾습니다.

![지난 대화 찾기](assets/screenshot-ko-01.png)

## 설치

데몬에서 플러그인을 켜 둬야 합니다(설정 → 플러그인). 그다음 Paseo 의 설정 → 플러그인 → 찾아보기에서 "대화 검색" 을 찾아 설치하거나, 다음을 실행합니다.

```sh
paseo plugin add rainsmaster/conversation-search
```

Paseo 플러그인 레지스트리에서 심사를 거친 판을 설치합니다. GitHub 의 최신 커밋을 설치하려면 `paseo plugin add git:rainsmaster/paseo-conversation-search` 를 실행합니다.

macOS 의 Paseo 0.18.2 이상이 필요합니다.

## 사용 순서

1. 사이드바 위쪽의 **대화 검색**을 누릅니다.
2. `retry` 처럼 찾을 낱말을 넣고 Enter 를 누릅니다.
3. 결과의 제목을 누르면 그 대화가 열리고, 터미널 대화는 이어 가는 명령이 복사됩니다. 맞은 글을 누르면 그 앞뒤 글이 펼쳐집니다.

| 입력 | 찾는 글 |
| --- | --- |
| `retry backoff` | 두 낱말이 모두 든 글(순서 상관없음) |
| `"retry backoff"` | 두 낱말이 이 순서로 붙어 있는 글 |
| `retry OR timeout` | 둘 중 하나라도 든 글(`OR` 는 대문자) |
| `retry -login` | retry 가 든 글 중 login 이 든 글은 뺌 |

## 기능

- **검색 화면**: Paseo 워크스페이스별로 묶은 결과, 보관한 워크스페이스와 터미널 대화는 따로 보입니다. 대소문자는 가리지 않고, 긴 낱말 안에 들어 있어도 찾습니다.
- **앞뒤 글 보기**: 맞은 글을 누르면 앞뒤 글을 2개씩 보여 줍니다. 맞은 글이 3개를 넘으면 **맞은 글 모두 보기**가 최근 것부터 300개까지 보여 줍니다.
- **필터**: 도구, 기간(오늘, 최근 7일, 최근 30일), 지시만 또는 답변만, 폴더. **도구 출력 포함**을 켜면 명령과 도구가 돌려준 결과도 찾습니다.
- **터미널 대화**: 제목을 누르면 이어 가는 명령을 복사하고, 맞는 Paseo 프로바이더를 쓸 수 있을 때 보이는 **가져오기**를 누르면 Paseo 에이전트로 엽니다.
- **워크스페이스 탭**: 워크스페이스 화면의 새 탭 메뉴(+)에서 **대화 검색**을 고르면 그 워크스페이스 폴더와 그 아래 폴더에서 연 대화만(다른 워크스페이스와 터미널 대화 포함) 찾는 탭이 열립니다.
- **입력창의 `/search`**: `/search retry` 를 넣고 Enter 를 누르면 그 낱말로 검색 화면이 열립니다. 에이전트에게는 보내지 않습니다.
- **첨부**: 입력창의 + 에서 **지난 대화의 글 첨부**를 고르면 예전 지시나 답변을 새 지시에 첨부합니다.
- **에이전트 도구**: 모든 Paseo 에이전트가 `search_past_conversations`, `read_past_conversation` 을 받으므로 "지난주에 웹훅 재시도 간격을 어떻게 바꿨는지 찾아서 알려 줘" 처럼 물어볼 수 있습니다. 에이전트는 지시와 답변만 찾고 도구 출력은 찾지 않습니다.
- Paseo 언어 설정에 따라 영어, 한국어, 중국어(간체)로 보입니다.

설명이 들어간 화면: [검색어 쓰는 법](assets/screenshot-ko-02.png), [앞뒤 대화 보기](assets/screenshot-ko-03.png), [좁혀 찾기](assets/screenshot-ko-04.png), [터미널에서 연 대화](assets/screenshot-ko-05.png), [워크스페이스 안에서 찾기](assets/screenshot-ko-06.png), [입력창에서 /search](assets/screenshot-ko-07.png), [지난 대화의 글 첨부](assets/screenshot-ko-08.png), [에이전트에게 찾게 하기](assets/screenshot-ko-09.png)

## 읽는 파일

| 도구 | 파일 |
| --- | --- |
| Claude Code | `~/.claude/projects/*/*.jsonl`(또는 `$CLAUDE_CONFIG_DIR/projects/*/*.jsonl`) |
| Codex | `~/.codex/sessions/**/rollout-*.jsonl`, `~/.codex/archived_sessions`, `~/.codex/session_index.jsonl`(또는 `$CODEX_HOME`) |
| Kimi Code CLI | `~/.kimi-code/sessions/*/session_*/agents/main/wire.jsonl`, `state.json` |

파일은 읽기만 합니다. 지시와 답변은 플러그인이 멈출 때까지 메모리에 두고, 파일이 늘어난 경우 늘어난 부분만, 다르게 바뀐 경우 전체를 다시 읽습니다. 검색할 때마다 맞은 터미널 대화의 제목도 읽습니다. 도구 출력은 남겨 두지 않으며, 도구 출력을 포함한 검색은 기록을 끝에서부터 훑어 검색 낱말이 든 줄만 해석합니다. 생각 과정, 보조 에이전트 대화, Paseo 나 도구가 지시에 끼워 넣은 알림은 건너뜁니다.

맞은 글의 일부, 펼친 앞뒤 글, 첨부 고르기 화면에 나온 글은 검색한 Paseo 앱으로 갑니다. 에이전트가 에이전트 도구로 찾은 글과 지시에 첨부한 글은 그 에이전트의 모델 제공사로 갑니다. 첨부는 대화 기록 파일을 `file://` 주소로 가리킵니다. 플러그인을 설치하거나 에이전트 도구가 바뀐 판으로 업데이트하면, 열려 있는 에이전트 세션은 도구를 받으려고 다음 지시 전에, 쉬고 있을 때 한 번 다시 시작합니다.

가져올 수 있는 터미널 대화를 정하려고 데몬에 쓸 수 있는 프로바이더를 묻고, 가져오기를 누르면 `paseo import <ID> --provider <도구> --cwd <폴더>` 를 실행합니다.

Claude Code 2.1.296~2.1.337, Codex 0.119~0.170(두 가지 기록 형식 모두), Kimi Code CLI 2.8 로 확인했습니다. 사용법과 제한 전체는 [OVERVIEW.ko.md](OVERVIEW.ko.md) 에 있습니다.

## 개발

```sh
git clone https://github.com/rainsmaster/paseo-conversation-search.git
cd paseo-conversation-search
npm install
npm run typecheck
npm test
paseo plugin install "$PWD"
paseo plugin reload conversation-search   # 고칠 때마다
```

| 경로 | 내용 |
| --- | --- |
| `server/records.ts` | 도구별 기록 형식 읽기, 검색어 맞추기, 파일 훑기 |
| `server/search.ts` | 기록 파일 찾기, 워크스페이스별 묶기, 모두 보기, 앞뒤 글, 첨부, 가져오기 |
| `server/tools.ts` | 에이전트 도구 |
| `shared/rpc.ts` | RPC 계약 |
| `client/search-screen.tsx` | 검색 화면과 워크스페이스 탭 |
| `client/text.ts` | 번역과 날짜 표시 |

## 라이선스

MIT
