# Paseo 대화 검색

[English](README.md)

호스트에 있는 Claude Code, Codex, Kimi Code 대화에서 지시와 답변을 찾는 [Paseo](https://paseo.sh) 플러그인입니다. 지금 작업과 보관한 작업의 Paseo 에이전트, 터미널에서 연 대화를 함께 찾습니다.

![retry 검색 결과](assets/screenshot-en.png)

## 기능

- 낱말은 순서와 대소문자에 상관없이, 긴 낱말 안에 들어 있어도 맞습니다. `"구절"` 은 그 낱말들이 같은 순서로 이어져 있을 때 맞습니다. 굵게, 인라인 코드, 제목, 인용, 표 표시는 지우고 Markdown 링크는 글자만 남겨 맞춥니다.
- 도구, 기간(오늘, 최근 7일, 최근 30일), 지시만 또는 답변만으로 좁히는 필터
- Paseo 작업별로 묶은 결과, 보관한 작업은 따로. 누르면 그 에이전트를 엽니다.
- 터미널 대화는 누르면 이어 가는 명령을 복사하고, Paseo 에이전트로 가져올 수 있습니다.
- 사이드바와 명령 목록(⌘K)에서 엽니다.
- Paseo 언어 설정에 따라 영어, 한국어, 중국어(간체)로 보입니다.

## 설치

데몬에서 플러그인을 켜 둬야 합니다(설정 → 플러그인). 그다음 실행합니다.

```sh
paseo plugin add git:rainsmaster/paseo-conversation-search
```

macOS 의 Paseo 0.18.2 이상이 필요합니다.

## 읽는 파일

| 도구 | 파일 |
| --- | --- |
| Claude Code | `~/.claude/projects/*/*.jsonl`(또는 `$CLAUDE_CONFIG_DIR/projects/*/*.jsonl`) |
| Codex | `~/.codex/sessions/**/rollout-*.jsonl`, `~/.codex/archived_sessions`, `~/.codex/session_index.jsonl`(또는 `$CODEX_HOME`) |
| Kimi Code CLI | `~/.kimi-code/sessions/*/session_*/agents/main/wire.jsonl`, `state.json` |

파일은 읽기만 합니다. 기록을 끝에서부터 4MB 씩 읽고 가장 긴 검색 낱말이 든 줄만 해석해, 수백 MB 짜리 파일도 빨리 찾습니다. 도구 실행 결과, 생각 과정, 보조 에이전트 대화, Paseo 나 도구가 지시에 끼워 넣은 알림은 건너뜁니다.

가져올 수 있는 터미널 대화를 정하려고 데몬에 쓸 수 있는 프로바이더를 묻고, 가져오기를 누르면 `paseo import <ID> --provider <도구> --cwd <폴더>` 를 실행합니다.

Claude Code 2.1.296~2.1.337, Codex 0.119~0.170(두 가지 기록 형식 모두), Kimi Code CLI 2.8 로 확인했습니다.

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
| `server/search.ts` | 기록 파일 찾기, 작업별 묶기, 모두 보기, 가져오기 |
| `shared/rpc.ts` | RPC 계약 |
| `client/search-screen.tsx` | 검색 화면 |
| `client/text.ts` | 번역과 날짜 표시 |

## 라이선스

MIT
