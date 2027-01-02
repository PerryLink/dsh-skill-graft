<div align="center">

# dsh-skill-graft

**외부 Agent Skill 생태계를 DeepSeek Harness에 안전하게 접목하는 네이티브 런타임**

`v0.5.1` · `DSH ^0.4.1-alpha.1` · `Node ^24.22.3 || >=26.13.1` · `Zero Runtime Deps` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · **한국어** · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> 호환성: DSH `^0.4.1-alpha.1` (기본 PTC `run_code` 모드 및 Cordis 4.3 정렬) · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · Cordis ID `perrylink-skill-graft` · 최근 검증 `dsh-v0.4.1-alpha.1` (2026-12-30)
<!-- /automd:compat -->

## 문제와 역할

외부 `SKILL.md`, `skills.sh`, ClawHub, Claude Code 플러그인, Cursor `.mdc`를 프롬프트에 그대로 주입하면 공급망 오염, 컨텍스트 절단, 동명 스킬 충돌, 비인가 스크립트 실행 위험이 발생합니다. `dsh-skill-graft`(Cordis ID `perrylink-skill-graft`)는 DSH `0.4.x`용 **제로 런타임 의존성 호스트 플러그인**으로 **정적 보안 감사 입고, PTC 적응, 초장문 분할, 세션 단조 가드, 네이티브 번들 졸업**을 제공합니다.

- **프로젝트 오염 제로 & 콜드 리스타트 복원**: 락파일은 `~/.dsh/skill-graft/dsh-skills-lock.json`(`0o600`), 스냅샷은 `~/.dsh/skill-graft/store/<sha256>/`(`0o700`)에 저장되며 재시작 시 자동 복원됩니다.
- **Layer 1 공급망 게이트 & TOCTOU 재검증**: `SEC-001`–`SEC-011` 규칙으로 경로 이탈, 심볼릭 링크 탈출, 숨김 문자, 파이프 다운로드를 차단하고, 스크립트 실행 시 SHA-256 승인 및 실행 직전 해시 재검증(`TOCTOU_HASH_MISMATCH`)과 `DSH_*` 환경 변수 제거를 수행합니다.
- **내장 스킬 비침범**: `GraftSkillProvider`(rank `250`)는 내장 스킬보다 낮은 우선순위를 가지며 충돌 시 `graft-<source>-<name>`으로 자동 구분합니다.

## 아키텍처 및 데이터 흐름

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-skill-graft-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-skill-graft-flow-v5-light.svg">
  <img alt="dsh-skill-graft 아키텍처 흐름" src="docs/assets/dsh-skill-graft-flow-v5-light.svg" width="100%">
</picture>

1. **감사 및 입고(Audit & Admit)**: `/graft add <spec>`가 `local:`, `github:`, `skills.sh:`, `/.well-known/skills/`, `clawhub:`, Cursor `.mdc`를 Layer 1 정적 스캔 후 v2 SHA-256 저장소와 원자적 락파일에 기록합니다.
2. **정규화 및 분할 라우팅(Normalize & Route)**: `6,000`자 초과 본문을 자동 분할하고 PTC `run_code`에 적응시키며, `.mdc` 규칙은 이중 KV-Cache 슬롯(`order: 130` / `260`)과 `order: 265` `<active_grafted_skills>` 압축 내성 앵커에 배치합니다.
3. **보호 실행(Guard & Run)**: `disallowed-tools` 포함 스킬 활성화 시 세션 단위 `ctx.tools.guard()`를 작동시키며, `graft_run_script`는 SHA-256 승인 + TOCTOU 재검증 + 최소 환경 변수로 실행하고 `context: fork`는 읽기 전용 `graft_run_forked` 서브에이전트에 격리합니다.
4. **텔레메트리 및 네이티브 졸업(Telemetry & Graduate)**: 7일 사용 통계를 `telemetry.json`에 저장하고 임계치 도달 시 `/graft graduate <name> <outDir>`로 실행 가능한 `dsh.bundle`로 컴파일합니다.

<!-- automd:compatible-skills -->
> 독립 샌드박스에서 **311개 중복 제거 외부 저장소** 자동 감사 및 E2E 검색 검증 완료: **278개 저장소 호환 통과(89.4%)**, **18,354+개 단일 Skill** 안전 입고. 전체 목록은 [docs/COMPATIBLE_SKILLS.md](docs/COMPATIBLE_SKILLS.md).
<!-- /automd:compatible-skills -->

## 빠른 시작

### 1. 플러그인 설치

```bash
dsh plugin --profile web add dsh-skill-graft
```

### 2. 마운트 확인

```powershell
dsh --profile web --dump-config | Select-String -Pattern 'id: perrylink-skill-graft' -Context 0,3
```

### 3. 첫 명령 실행

세션에서 다음과 같이 입력해 보세요:
> `/graft add local:<스킬 디렉터리>`로 로컬 `SKILL.md` / `.mdc`를 감사·가져오기한 뒤 `/graft info <name>`으로 분할과 텔레메트리를 확인하거나 `graft_search`로 검색해 줘.

제거: `dsh plugin --profile web remove dsh-skill-graft`.

## 핵심 기능 및 보안 경계

| 진입 유형 | 이름 | 보안 메커니즘 및 용도 |
| :--- | :--- | :--- |
| 슬래시 명령 | `/graft add \| list \| info \| update` | 다중 소스 탐색 및 안전 언패킹(Claude `hooks`/`bin` 제거, ClawHub `install` 박리 후 격리) |
| 슬래시 명령 | `/graft audit \| trust \| deactivate \| remove \| gc \| graduate` | Layer 1 감사, 신뢰 등급 전환, `tools.guard` 해제, 고아 스냅샷 GC, 네이티브 `dsh.bundle` 졸업 |
| 에이전트 도구 | `graft_search` / `graft_read_section` / `graft_inspect` | 제로 의존 한영 BM25 검색(격리 제외), 경로 이탈 방지 섹션/참고문서 읽기(`recoveryHint`), 로컬 감사 |
| 에이전트 도구 | `graft_run_script` / `graft_run_forked` | SHA-256 승인 + 실행 전 TOCTOU 재검증 + `DSH_*` 환경 제거; `context: fork` 읽기 전용 서브에이전트 격리 |

상세 아키텍처와 위협 모델은 [ARCHITECTURE.md](ARCHITECTURE.md) 및 [SECURITY.md](SECURITY.md)를 참고하세요.

## 설정

| 키 | 기본값 | 설명 |
| :--- | :--- | :--- |
| `dshHome` | `$DSH_HOME` 또는 `~/.dsh` | 콘텐츠 주소 저장소 및 기본 락파일 루트 디렉터리 |
| `lockfilePath` | `<dshHome>/skill-graft/dsh-skills-lock.json` | 사용자 지정 락파일 경로; `null` 또는 `false` 시 디스크 영속화 비활성화 |
| `telemetryPath` | `<dirname(lockfilePath)>/telemetry.json` | 7일 텔레메트리 저장 경로; `null` 또는 `false` 시 메모리 전용 |
| `storeRoot` | `<dshHome>/skill-graft/store` | 콘텐츠 주소 스냅샷 저장소(`0o700` 자동 생성) |
| `autoHydrate` | `true` | 시작 시 락파일에서 스킬과 신뢰 등급 자동 복원 |
| `projectionStateSchema` | `undefined` | 선택적 Zod schema; 전달 시 `ctx.sessionProjections`에 영속 폴더 등록 |
| `volatileConfig.defaultTimeoutMs` | `30000` | 원격 가져오기 및 스크립트 승인 기본 타임아웃(ms) |
| `volatileConfig.catalogBudgetChars` | `8000` | 스킬 카탈로그 인덱스 문자 예산 |
| `volatileConfig.graduationCallThreshold7d` | `20` | 네이티브 졸업을 제안할 7일 호출 횟수 임계치 |
| `volatileConfig.graduationScriptThreshold7d` | `10` | 네이티브 졸업을 제안할 7일 스크립트 실행 임계치 |

전체 타입 정의는 [types.d.ts](types.d.ts)를 참고하세요.

## 개발 및 라이선스

```bash
# 전체 단위 테스트 및 11개 언어 README 동기화 검사 실행
npm run check

# E2E 스모크 테스트 실행
npm run test:e2e
```

- **요구 사항**: Node `^24.22.3 || >=26.13.1`, DSH `^0.4.1-alpha.1`
- **선언 권한**: `fs:read`, `fs:write`, `subprocess`, `network:egress`, `credentials:read`, `system-prompt:write`, `tools:register`
- **라이선스**: [Apache-2.0](LICENSE)
