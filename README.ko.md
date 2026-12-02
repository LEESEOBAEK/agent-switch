# Agent Switch

[English](./README.md) | [한국어](./README.ko.md)

**Agent Switch**는 프로젝트별 에이전트 스킬 설정(`AGENTS.md`, `CLAUDE.md`, `docs/agents/*.md`)을 반복적인 대화형 Q&A 없이 시각적으로 토글·비교·적용할 수 있는 로컬 웹 UI 및 CLI 도구입니다.

[`mattpocock/skills`](https://github.com/mattpocock/skills) 및 호환 `AGENTS.md` / `CLAUDE.md` 워크플로를 위한 독립 컴패니언 도구로 제작되었으며, 외부 API 호출 없이 100% 로컬(`127.0.0.1`)에서 동작합니다.

![Agent Switch Workbench](docs/assets/overview.png)

## 주요 기능

- **비파괴 Managed Section 업데이트**: `AGENTS.md`와 `CLAUDE.md`의 `## Agent skills` 영역만 제자리에서 수정·제거하며, 사용자가 직접 작성한 프로젝트 규칙은 그대로 보존합니다.
- **실시간 Apply Plan 및 Diff 미리보기**: 디스크에 쓰기 전 생성(`CREATE`), 섹션 갱신(`SECTION`), 파일 수정(`UPDATE`), 삭제(`DELETE`) diff를 줄 단위로 미리 확인합니다.
- **원클릭 프리셋 (UI + CLI)**: 기본 프리셋 4종(`내 기본 구성`, `로컬 모노레포`, `GitHub 팀 협업`, `멀티 컨텍스트 모노레포`)과 커스텀 프리셋을 UI와 CLI 모두에서 바로 적용할 수 있습니다.
- **멀티 Workspace Matrix 뷰**: 여러 저장소의 설정 상태를 한 표에서 비교하고 인라인으로 전환합니다.
- **안전 가드**:
  - 편집 중 외부에서 파일이 바뀌면 해시 불일치(`stale_disk`)를 감지해 덮어쓰기를 차단합니다.
  - `## Agent skills` 섹션이 중복된 파일은 자동 수정을 잠급니다(`LOCKED`).
  - 미적용 변경이 있을 때 재스캔 전 보존/초기화를 확인합니다.
- **한/영 전환 지원**: 기본 영문 UI에 헤더의 `EN / KO` 버튼으로 즉시 한국어 전환을 지원합니다.
- **Node.js 20+ & Bun 호환**: 로컬 API 서버와 CLI 모두 순수 Node.js 표준 모듈 기반으로 동작합니다.

![Agent Switch Apply Plan Diff](docs/assets/apply-plan.png)

## 빠른 시작

### npx / bunx로 바로 실행 (Node.js 20+ 또는 Bun)

원하는 프로젝트 폴더에서 바로 실행하세요:

```bash
npx @iamseobaek/agent-switch
# 또는
bunx @iamseobaek/agent-switch
```

현재 폴더를 Workspace로 자동 등록하고 로컬 서버(`http://127.0.0.1:4311`)와 웹 UI를 엽니다. 이미 서버가 실행 중이면 재사용하고 현재 폴더만 연결합니다.

전역 설치해서 `agent-switch` 명령어로 쓰려면:

```bash
npm install -g @iamseobaek/agent-switch
agent-switch
```

### 소스에서 설치

```bash
git clone https://github.com/LEESEOBAEK/agent-switch.git
cd agent-switch

# Bun 사용 시
bun install && bun run build && bun link

# 또는 npm 사용 시 (Node.js 20+)
npm install && npm run build && npm link
```

## CLI 사용법

```bash
# 현재 폴더를 등록하고 로컬 웹 UI 열기
agent-switch [--no-open] [--port 4311] [--path <dir>]

# 실제 파일을 수정하지 않고 Apply Plan 미리보기
agent-switch apply --preset local-default --dry-run

# 프리셋을 바로 적용 (ID, 영문명, 한국어 별칭 모두 지원)
agent-switch apply --preset "내 기본 구성" --path /path/to/repo

# 도움말 보기
agent-switch --help
```

### 기본 프리셋

| ID | 이름 (EN / KO) | 구성 요약 |
| --- | --- | --- |
| `local-default` | Local Default / 내 기본 구성 | Local Markdown · 기본 5종 · Single-context · `AGENTS.md` & `CLAUDE.md` |
| `local-monorepo` | Local Monorepo / 로컬 모노레포 | Local Markdown · 기본 5종 · Multi-context · `AGENTS.md` & `CLAUDE.md` |
| `github-team` | GitHub Team / GitHub 팀 협업 | GitHub + PR 트리아지 · 기본 5종 · Single-context · `AGENTS.md` |
| `monorepo-multi` | Multi-context Monorepo / 멀티 컨텍스트 모노레포 | GitHub + PR 트리아지 · 기본 5종 · Multi-context · `AGENTS.md` & `CLAUDE.md` |

등록된 Workspace 목록과 커스텀 프리셋은 `~/.agent-switch/state.json`에 저장됩니다(`AGENT_SWITCH_DATA_DIR` 환경 변수로 경로 변경 가능).

## 개발 명령어

```bash
bun install
bun run dev        # 로컬 API (4311) + Vite 개발 서버 (5173) 동시 실행
bun test           # 단위 및 API 통합 테스트
bun run typecheck  # TypeScript 타입 체크
bun run build      # 타입 체크 + Vite 빌드 + Node/Bun CLI 번들링
```

## 아키텍처 및 도메인 문서

- [GLOSSARY.md](./GLOSSARY.md) — 핵심 도메인 용어 정의 (`Workspace`, `Switch Config`, `Preset`, `Entry File`, `Managed Section`, `Apply Plan`)
- [docs/adr/0001-local-web-ui-and-non-destructive-apply.md](./docs/adr/0001-local-web-ui-and-non-destructive-apply.md) — 아키텍처 의사결정 기록

## 크레딧 및 라이선스

- **Agent Switch**는 [MIT License](./LICENSE) (`Copyright (c) 2026 LEESEOBAEK`)로 배포됩니다.
- 생성되는 `docs/agents/*.md` 템플릿은 [`mattpocock/skills`](https://github.com/mattpocock/skills) (MIT License, `Copyright (c) 2026 Matt Pocock`)의 규약을 따릅니다. 자세한 저작권 고지는 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)를 참고하세요.
