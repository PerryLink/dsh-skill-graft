<div align="center">

# dsh-skill-graft

**Native Runtime for Safely Grafting External Agent Skills into DeepSeek Harness**

`v0.5.1` · `DSH ^0.4.1-alpha.1` · `Node ^24.22.3 || >=26.13.1` · `Zero Runtime Deps` · `Apache-2.0`

[简体中文](README.md) · **English** · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> Compatibility: DSH `^0.4.1-alpha.1` (aligned with default PTC `run_code` mode and Cordis 4.3) · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · Cordis ID `perrylink-skill-graft` · Verified on `dsh-v0.4.1-alpha.1` (2026-12-30) · Community plugin
<!-- /automd:compat -->

## Why dsh-skill-graft

Dropping external `SKILL.md`, `skills.sh`, ClawHub, Claude Code plugins, or Cursor `.mdc` rules straight into an agent prompt invites supply-chain poisoning, context truncation, skill name collisions, and unguarded script execution. `dsh-skill-graft` (Cordis ID `perrylink-skill-graft`) is a **zero-dependency host-side runtime** for DSH `0.4.x` that handles **static security auditing, PTC adaptation, anti-truncation chunking, monotonic session guards, and native bundle graduation**.

- **Zero repo pollution & cold-restart hydration**: Stores lockfiles at `~/.dsh/skill-graft/dsh-skills-lock.json` (`0o600`) and content-addressed snapshots in `~/.dsh/skill-graft/store/<sha256>/` (`0o700`), restoring skills, trust tiers, and script approvals automatically on restart.
- **Layer 1 supply-chain gate & TOCTOU re-check**: Static rules `SEC-001`–`SEC-011` block path traversal, symlink escapes, bidi/hidden characters, and piped shell downloads; script execution requires SHA-256 user approval, re-verifies the file hash immediately before spawn (`TOCTOU_HASH_MISMATCH`), and strips `DSH_*` host secrets from env.
- **Never overrides built-in skills**: `GraftSkillProvider` (rank `250`) yields to built-ins and disambiguates collisions as `graft-<source>-<name>`.

## Architecture & Flow

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-skill-graft-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-skill-graft-flow-v5-light.svg">
  <img alt="dsh-skill-graft architecture flow" src="docs/assets/dsh-skill-graft-flow-v5-light.svg" width="100%">
</picture>

1. **Audit & Admit**: `/graft add <spec>` ingests `local:`, `github:`, `skills.sh:`, `/.well-known/skills/`, `clawhub:`, and Cursor `.mdc` through Layer 1 static checks into a v2 SHA-256 store and atomic lockfile.
2. **Normalize & Route**: Chunks bodies over `6,000` chars by heading or 3,500-char windows, adapts PTC `run_code` guidance, and places `.mdc` rules into dual KV-Cache slots (`order: 130` / `260`) plus an `order: 265` `<active_grafted_skills>` compaction anchor.
3. **Guard & Run**: Activates session-scoped `ctx.tools.guard()` for `disallowed-tools`; runs `graft_run_script` behind SHA-256 approval + TOCTOU re-verification + minimal env allowlist; isolates `context: fork` skills in read-only `graft_run_forked` subagents.
4. **Telemetry & Graduate**: Persists 7-day usage to `telemetry.json` and compiles high-frequency skills into runnable native `dsh.bundle` plugins via `/graft graduate <name> <outDir>`.

<!-- automd:compatible-skills -->
> Automated sandbox audit & E2E retrieval across **311 deduplicated external repos**: **278 repos compatible (89.4%)**, **18,354+ individual skills** safely admitted. Full catalog in [docs/COMPATIBLE_SKILLS.md](docs/COMPATIBLE_SKILLS.md).
<!-- /automd:compatible-skills -->

## Quickstart

### 1. Install the Plugin

```bash
dsh plugin --profile web add dsh-skill-graft
```

### 2. Verify Installation

```powershell
dsh --profile web --dump-config | Select-String -Pattern 'id: perrylink-skill-graft' -Context 0,3
```

### 3. Run Your First Command

Try in your session:
> Run `/graft add local:<your-skill-dir>` to audit and import a local `SKILL.md` / `.mdc`, inspect it with `/graft info <name>`, or ask the model to query grafted skills via `graft_search`.

Uninstall: `dsh plugin --profile web remove dsh-skill-graft`.

## Capabilities & Security Boundaries

| Entry Type | Name | Security Mechanism & Purpose |
| :--- | :--- | :--- |
| Slash Command | `/graft add \| list \| info \| update` | Multi-source discovery & safe unpacking (strips `hooks`/`bin` from Claude plugins; quarantines ClawHub `install` directives) |
| Slash Command | `/graft audit \| trust \| deactivate \| remove \| gc \| graduate` | Layer 1 audit, live trust tier updates, `tools.guard` release, orphan snapshot GC, and native `dsh.bundle` graduation |
| Agent Tool | `graft_search` / `graft_read_section` / `graft_inspect` | Zero-dep CJK+EN BM25 search (excludes quarantined), traversal-safe section/reference reader with `recoveryHint`, local audit |
| Agent Tool | `graft_run_script` / `graft_run_forked` | SHA-256 approval + pre-exec TOCTOU hash re-check + `DSH_*` env scrubbing; read-only subagent isolation for `context: fork` |

Full architecture and threat model: [ARCHITECTURE.md](ARCHITECTURE.md) and [SECURITY.md](SECURITY.md).

## Configuration

| Key | Default | Description |
| :--- | :--- | :--- |
| `dshHome` | `$DSH_HOME` or `~/.dsh` | Root directory for content-addressed store and default lockfile |
| `lockfilePath` | `<dshHome>/skill-graft/dsh-skills-lock.json` | Custom lockfile path; set `null` or `false` to disable disk persistence |
| `telemetryPath` | `<dirname(lockfilePath)>/telemetry.json` | 7-day telemetry persistence path; set `null` or `false` for in-memory only |
| `storeRoot` | `<dshHome>/skill-graft/store` | Content-addressed snapshot store directory (created with `0o700`) |
| `autoHydrate` | `true` | Automatically restore grafted skills and trust tiers from lockfile at startup |
| `projectionStateSchema` | `undefined` | Optional Zod schema to register a persistent folder on `ctx.sessionProjections` |
| `volatileConfig.defaultTimeoutMs` | `30000` | Default timeout (ms) for remote fetches and script approvals |
| `volatileConfig.catalogBudgetChars` | `8000` | Character budget for the skill catalog index |
| `volatileConfig.graduationCallThreshold7d` | `20` | 7-day invocation threshold to suggest native bundle graduation |
| `volatileConfig.graduationScriptThreshold7d` | `10` | 7-day script run threshold to suggest native bundle graduation |

Full TypeScript definitions in [types.d.ts](types.d.ts).

## Development & License

```bash
# Run all unit tests and 11-language README sync check
npm run check

# Run E2E smoke test
npm run test:e2e
```

- **Requirements**: Node `^24.22.3 || >=26.13.1`, DSH `^0.4.1-alpha.1`
- **Declared Capabilities**: `fs:read`, `fs:write`, `subprocess`, `network:egress`, `credentials:read`, `system-prompt:write`, `tools:register`
- **License**: [Apache-2.0](LICENSE)
