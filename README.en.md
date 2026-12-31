# dsh-skill-graft

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-3366CC?style=flat-square&labelColor=2B3245)](LICENSE)
[![DSH plugin](https://img.shields.io/badge/dsh--plugin-✅-green)](https://github.com/topics/dsh-plugin)
[![Node](https://img.shields.io/badge/node-%5E24.22.3%20%7C%7C%20%3E%3D26.13.1-339933?style=flat-square&labelColor=2B3245)](#compatibility)

**Safely graft external Agent Skill ecosystems into DeepSeek Harness — supply-chain auditing, PTC adaptation, anti-truncation chunking, hard tool guards, and native plugin graduation.**

<!-- automd:compat -->
> Compatibility: DSH `^0.4.1-alpha.1` (aligned with default PTC `run_code` mode & Cordis 4.3) · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · Cordis ID `perrylink-skill-graft` · Last verified `dsh-v0.4.1-alpha.1` (2026-12-30) · Community plugin, unaffiliated with DeepSeek
<!-- /automd:compat -->

[简体中文](README.md) · [English](README.en.md) · [Español](README.es.md) · [Português](README.pt.md) · [हिन्दी](README.hi.md)

```sh
dsh plugin --profile web add dsh-skill-graft
```

> **First-5-minute smoke checklist**: (1) Zero-config out of the box — the lockfile defaults to `~/.dsh/skill-graft/dsh-skills-lock.json` (`0o700`/`0o600`), never polluting your project root; (2) external skills triggering high-severity static warnings are automatically placed in `quarantined` (`modelInvocable: false`), and scripts require a SHA-256 approval card with `DSH_*` env scrubbing before execution; (3) cold restarts automatically re-hydrate grafted skills, trust tiers, and script approvals from the lockfile.

### First Thing to Try After Installing

> Run `/graft add local:<your-skill-dir>` to audit and import a local `SKILL.md` / `.mdc`, then run `/graft info <name>` to inspect its audit, chunking, and telemetry details, or ask the model to call `graft_search`.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-skill-graft-flow-v5-dark.svg">
  <img alt="dsh-skill-graft architecture flow" src="docs/assets/dsh-skill-graft-flow-v5-light.svg" width="100%">
</picture>

## What It Is

`dsh-skill-graft` is a zero-dependency host-side ESM plugin for DeepSeek Harness (DSH) `0.4.x`. It brings external Agent Skills — GitHub repositories, `skills.sh`, `/.well-known/skills/`, ClawHub, Claude Code (including plugin bundles), and Cursor `.mdc` rules — into DSH's native runtime safely and deterministically.

**Clear division of responsibility: execution isolation belongs to the official sandbox, general prompt-injection/secret defense belongs to `dsh-defend` / `dsh-security-pack`, and external Skill admission, PTC adaptation, chunking, and graduation belong to this package.**

It never overwrites the base system-prompt prefix, never shadows built-in DSH skills (collisions are automatically disambiguated as `graft-<source>-<name>`), and adds no separate Web UI panel — reusing DSH native Skills, PTC tools, slash commands, and approval cards directly.

## Quick Start in 3 Steps

### 1. Install

```sh
# From npm (recommended once published)
dsh plugin --profile web add dsh-skill-graft

# Or from a local checkout (development / verification)
dsh plugin --profile web add D:\DSHproject\repos\dsh-skill-graft --ignore-scripts
```

### 2. Minimal Configuration (Zero-Config Default)

Works immediately without configuration. Override paths or volatile budgets in your profile patch only if needed:

```yaml
- insert:
    - id: perrylink-skill-graft
      name: dsh-skill-graft
      config:
        dshHome: ""
        lockfilePath: ""
        autoHydrate: true
        volatileConfig:
          defaultTimeoutMs: 30000
          catalogBudgetChars: 8000
```

### 3. Verify & Uninstall

```sh
# macOS / Linux
dsh --profile web --dump-config | grep -A3 'id: perrylink-skill-graft'

# Windows PowerShell
dsh --profile web --dump-config | Select-String -Pattern 'id: perrylink-skill-graft' -Context 0,3

# Run /graft list in a session to confirm command registration
# Uninstall: dsh plugin --profile web remove dsh-skill-graft (keeps ~/.dsh/skill-graft/ lockfile & store)
```

### Runtime Overhead & Permissions at a Glance

| Dimension | Details |
| --- | --- |
| Mounted surfaces | `GraftSkillProvider` (rank `250`), provided service `perrylinkSkillGraft` (dual-track `provideServiceCompat`), 5 dual-mode tools (`graft_*`), `/graft` command, session-scoped `ctx.tools.guard`, dual-layer KV-cache `ctx.systemPrompt.context` (`order: 130/260` + `order: 265` compaction anchor, `interpolate: false`) |
| Declared capabilities | `fs:read`, `fs:write`, `subprocess`, `network:egress`, `credentials:read`, `system-prompt:write`, `tools:register` |
| Declared labels | `prompt-modification` (used strictly for dual-layer `.mdc` passive rules and `<active_grafted_skills>` compaction anchor; never rewrites system prompt prefix) |
| Persistence paths | `~/.dsh/skill-graft/store/<sha256>/` (`0o700`), atomic `dsh-skills-lock.json` (`0o600`), and atomic 7-day `telemetry.json` (`0o600`) |
| Runtime dependencies | Zero third-party runtime dependencies (pure Node ESM; synchronous Standard Schema V1 `schema`; optional `@deepseek-ai/cordis` peer; `abortSignalAny=0` zero-leak cancellation) |

### Install from DSH Desktop Marketplace

All PerryLink plugins can be browsed in the built-in DSH Desktop marketplace: **Marketplace → Sources → Add Source → paste** `https://perrylink-dsh-catalog.perrylink.workers.dev/catalog-source.json` **→ Select**. Installation still requires marketplace npm identity verification and your confirmation.

## Core Capabilities

- **Multi-source discovery & safe unpacking**: Discovers nested `**/SKILL.md` (depth `<= 4`), `.cursor/rules/*.mdc`, and standalone `.mdc` directories (named by filename) with full multiline YAML list/block-scalar parsing; unpacks Claude Code plugin bundles safely (extracting only `skills/` and `commands/`, stripping `hooks`/`monitors`/`bin`/`workflows`); isolates GitHub clones with strict ref/owner allowlists, `GIT_CONFIG_NOSYSTEM=1`, and 40-char SHA fetch; strips ClawHub `install`/`postinstall`/`requires.bins` directives and forces quarantine.
- **Layer 1 supply-chain gate & atomic v2 lockfile**: Runs `SEC-001`–`SEC-011` static rules before admission to block path traversal, symlink escapes, unexpected `node_modules/`, Unicode bidi/hidden characters (allowing valid leading UTF-8 BOM), backslash-continued `curl \ | sh`, PowerShell `iwr/irm | iex` (including backtick continuations and `-enc`), and `base64 -d | sh`; writes lockfile and telemetry atomically via `writeFileAtomic`.
- **EN/CJK BM25 search, PTC adaptation & anti-truncation chunking**: `graft_search` uses zero-dependency field-weighted BM25 (EN stemming + CJK bigrams); detects `run_code` PTC mode and appends `tools.*` SDK mapping hints; splits bodies over `6,000` chars by headings or 3,500-char windows, returning actionable `recoveryHint` guidance on `graft_read_section` / `graft_run_script` errors.
- **Session-scoped tool guard, dual-layer KV-cache `.mdc` & compaction anchor**: `ctx.tools.guard()` unions global and per-session deny scopes and binds real DSH `skill` activations (with 128-session LRU); splits `.mdc` rules into static prefix (`order: 130` `alwaysApply`) and dynamic tail (`order: 260` `globs` with Windows/POSIX normalization and `**` matching), plus an `order: 265` `<active_grafted_skills>` anchor preserving active skills and unread sections across compaction.
- **SHA-256 script approval & isolated fork runner**: `graft_run_script` enforces `realpath` containment under `scripts/`, triggers a `ctx.userQuestions.ask` approval card showing the script's SHA-256 and countdown on first run, scrubs `DSH_*` host env vars (preserving `SystemRoot`/`COMSPEC`/`PATHEXT` on Windows), and supports LEV-7 background Jobs; `graft_run_forked` runs `context: fork` skills in an isolated read-only subagent.
- **Persistent telemetry & runnable native graduation**: Persists 7-day telemetry to `~/.dsh/skill-graft/telemetry.json`; `/graft graduate` copies `scripts/` and `SKILL.md` into an executable DSH `0.4.x` `dsh.bundle` powered by `ctx.subprocess.spawn` (non-masking by default; pass `--mask` to record `graduatedBundle`).

## How It Works

1. **Audit & Admit**: `/graft add <spec>` fetches or scans the source, runs Layer 1 static checks, hashes the folder with v2 SHA-256, copies it into `~/.dsh/skill-graft/store/<hash>/`, and persists provenance to `~/.dsh/skill-graft/dsh-skills-lock.json`.
2. **Normalize & Route**: Leniently parses `SKILL.md` / `.mdc`, expands `${CLAUDE_SKILL_DIR}`, `${CLAUDE_PLUGIN_ROOT}`, `${CLAUDE_PROJECT_DIR}`, `${user_config.*}`, and `$ARGUMENTS`, logs `droppedFields`, registers standard skills in `GraftSkillProvider` (rank `250`), and routes glob-matched `.mdc` rules through `ctx.systemPrompt.context`.
3. **Guard & Run**: Activating a skill with `disallowed-tools` engages `ctx.tools.guard()`; `graft_run_script` verifies SHA-256 approval and runs under a minimal env allowlist via `ctx.subprocess.spawn`; `context: fork` skills execute in a read-only forked agent.
4. **Hydrate & Graduate**: Cold restarts automatically hydrate entries and script approvals from the lockfile; high-frequency skills can graduate to native bundles via `/graft graduate <name> <outputDir>`.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the full design and six-archetype routing specification.

## Commands & Tools

All tools conform to DSH `0.4.x` PTC contracts (`additionalProperties: false`, single-line `description <= 200` chars, structured `output.schema` + `output.render`, explicit `isConcurrencySafe`):

| Surface | Name | Concurrency / Approval | Purpose |
| --- | --- | --- | --- |
| Slash command | `/graft add <spec>` | Writes lockfile | Audit and import skills from `local:`, `github:`, `skills.sh:`, `/.well-known/skills/`, or `clawhub:` (supports quoted paths with spaces) |
| Slash command | `/graft list` | Read-only | List grafted skills, archetypes, trust tiers, and chunking status |
| Slash command | `/graft info <name>` | Read-only | Inspect a skill's source, chunking stats, disallowed tools, dropped fields, and 7-day telemetry |
| Slash command | `/graft update [name]` | Writes lockfile | Re-fetch/re-audit and refresh one or all grafted skills |
| Slash command | `/graft deactivate [name]` | In-memory | Release active session/global `disallowed-tools` guard restrictions |
| Slash command | `/graft audit <dir>` | Read-only | Run Layer 1 static security audit and v2 SHA-256 hash on a local directory |
| Slash command | `/graft trust <name> <tier>` | Writes lockfile | Hot-update trust tier (`quarantined` / `sandboxed` / `trusted`) and persist |
| Slash command | `/graft remove <name>` | Writes lockfile | Remove a grafted skill entry, release its guard, and update the lockfile |
| Slash command | `/graft gc [--dry-run]` | Writes disk | Prune unreferenced 64-hex orphan store snapshots under `~/.dsh/skill-graft/store/` while preserving referenced & non-hash dirs |
| Slash command | `/graft graduate <name> <outDir> [--mask]` | Writes disk | Compile a high-frequency skill (with `scripts/`) into a runnable DSH `0.4.x` `dsh.bundle`; pass `--mask` to shadow the grafted entry |
| Agent tool | `graft_search` | Concurrency-safe | Zero-dep EN/CJK BM25 field-weighted search over grafted skills (excludes `quarantined` by default) |
| Agent tool | `graft_read_section` | Concurrency-safe | Read chunked sections by `sectionId` (cold-cache self-healing + `recoveryHint`) or contained `references/` docs |
| Agent tool | `graft_inspect` | Concurrency-safe | Run Layer 1 static security audit and hash computation on a local directory |
| Agent tool | `graft_run_script` | Non-concurrent · Approval | Run a SHA-256-approved `scripts/` file in a scrubbed environment (background Jobs, `fiber.signal` cancel, `recoveryHint`) |
| Agent tool | `graft_run_forked` | Concurrency-safe | Run a `context: fork` skill inside an isolated read-only DSH subagent |

### Examples

Slash commands:

```text
> /graft add local:C:\path\to\smoke-readonly-sop
Admitted (1): smoke-readonly-sop [sandboxed]

> /graft list
Grafted skills (1):
- smoke-readonly-sop [sandboxed] (script-automation, chunked)
```

Tool call (reading a contained `references/` document):

```json
{"name": "smoke-readonly-sop", "referencePath": "references/checklist.md"}
```

```text
Section references/checklist.md: checklist.md (123 chars)
```

Tool call (blocked path traversal):

```json
{"name": "smoke-readonly-sop", "referencePath": "../SKILL.md"}
```

```text
Section or reference not found
```

## Configuration

Common configuration and volatile keys (full types in [types.d.ts](types.d.ts)):

| Key | Default | Meaning |
| --- | --- | --- |
| `dshHome` | `$DSH_HOME` or `~/.dsh` | Base directory for the content-addressed store and default lockfile |
| `lockfilePath` | `<dshHome>/skill-graft/dsh-skills-lock.json` | Custom lockfile path; set to `null` or `false` to disable disk persistence |
| `telemetryPath` | `<dirname(lockfilePath)>/telemetry.json` | 7-day telemetry persistence path; set to `null` or `false` for in-memory only |
| `storeRoot` | `<dshHome>/skill-graft/store` | Content-addressed store directory (`0o700`) |
| `autoHydrate` | `true` | Automatically hydrate grafted skills and trust tiers on startup |
| `projectionStateSchema` | `undefined` | Optional Zod schema to register the projection with host `ctx.sessionProjections` |
| `volatileConfig.defaultTimeoutMs` | `30000` | Default timeout (ms) for remote fetches and script approvals |
| `volatileConfig.catalogBudgetChars` | `8000` | Character budget for the skill catalog index |
| `volatileConfig.graduationCallThreshold7d` | `20` | 7-day invocation count threshold for graduation recommendations |
| `volatileConfig.graduationScriptThreshold7d` | `10` | 7-day script run threshold for graduation recommendations |

## Security Boundaries, Permissions & Known Limitations

- **Shared-process & network boundary**: DSH plugins share the host process; `ctx.sandbox` constrains subprocess file writes rather than acting as an OS-level network firewall. Static rules, minimal env allowlists, and `quarantined` isolation materially reduce supply-chain and prompt-injection risk, but cannot prove in-process that a third-party script makes zero network calls. See [SECURITY.md](SECURITY.md) for the threat model.
- **Honest capability declarations**: `dsh.capabilities` declares `["fs:read", "fs:write", "subprocess", "network:egress", "credentials:read", "system-prompt:write", "tools:register"]` with `dsh.labels: ["prompt-modification"]`. `system-prompt:write` and `prompt-modification` are used strictly to append glob-matched Cursor `.mdc` passive rules via `ctx.systemPrompt.context`, never to rewrite the system-prompt prefix or `AGENTS.md`.
- **Credential & env isolation**: `${user_config.*}` values are resolved once on demand via `ctx.credentials.resolve` and never written to the lockfile; `DSH_*`, `OPENAI_*`, `ANTHROPIC_*`, and other host secrets are stripped before script execution.
- **Hash-bound script approvals**: Script approvals are bound to the file's SHA-256 hash; any modification immediately invalidates the prior approval.

## Compatibility

| Aspect | Status |
| --- | --- |
| DeepSeek Harness | `^0.4.1-alpha.1` (verified `DSC-14` `DSH-ENTRY runtime` PASS, 8/8 E2E smoke, and real `web` profile PTC smoke: `/graft add/list/info/deactivate`, BM25 `graft_search`, `references/` chunking & traversal block, `recoveryHint`, `graft_run_script` SHA-256 approval & env scrubbing, and session-scoped `ctx.tools.guard` hard block) |
| Node.js | `^24.22.3 \|\| >=26.13.1` |
| Cordis ID | `perrylink-skill-graft` (Cordis 4.3 + upstream `4.0.0-rc.17` forward-compat: dual-track `provide`, synchronous Standard Schema V1 `schema`, zero-leak `fiber.signal` cancellation) |
| OS | Windows, macOS, Linux (pure Node ESM, zero native binaries) |
| Models | Any (adapts automatically to default PTC `run_code` and classic tool-calling modes) |

<!-- automd:compatible-skills -->
### Verified Compatible External Skills (278/311 Repositories, 89.4%)

Automated sandbox verification across **311 deduplicated external repositories** (GitHub Top, Claude ecosystem, WorkBuddy, ClawHub, Cursor `.mdc`, `skills.sh`): **278 repositories compatible (89.4%; 89.4% excluding clone timeouts)** with **18,354+ individual skills admitted** and zero unresolved importer/runtime gaps.

- Representative verified repos: `github:mattpocock/skills` (39) · `github:obra/superpowers` (15) · `github:multica-ai/andrej-karpathy-skills` (2) · `github:DietrichGebert/ponytail` (15) · `github:anthropics/skills` (18) · `github:nextlevelbuilder/ui-ux-pro-max-skill` (13)
- Full catalog with copy-pasteable `/graft add` commands: [docs/COMPATIBLE_SKILLS.md](docs/COMPATIBLE_SKILLS.md)
<!-- /automd:compatible-skills -->

## FAQ

**Does importing skills pollute my project root, or disappear after a DSH restart?**
No. In zero-config mode, the lockfile is written to `~/.dsh/skill-graft/dsh-skills-lock.json` (`0o600`) and skill snapshots live in `~/.dsh/skill-graft/store/<sha256>/` (`0o700`), leaving your workspace clean. On cold restart, the plugin automatically hydrates all grafted skills, trust tiers, and script approvals.

**Can an external skill shadow or overwrite a built-in DSH skill?**
No. `GraftSkillProvider` runs at rank `250` (below built-in skills) and automatically renames collisions to `graft-<source>-<name>`.

**Will suspicious scripts or ClawHub install hooks run automatically on import?**
No. Layer 1 static checks reject `curl | sh`, path traversal, symlink escapes, and hidden Unicode characters before admission; ClawHub `install`/`postinstall` directives are stripped and quarantined; every script in `scripts/` requires explicit human SHA-256 approval before its first run.

**Why isn't there a standalone Web UI panel?**
DSH already provides native Skills views and approval cards, and the ecosystem already has unified capability menus. Avoiding a duplicate UI prevents entry-point clutter while keeping `/graft`, the 5 PTC tools, and native approval cards crisp and predictable.

## Ecosystem & Interoperability

`dsh-skill-graft` is part of the PerryLink DeepSeek Harness plugin family:

- **Successor for external Skill reuse from `dsh-claude-move`**: During `dsh-claude-move`'s 180-day Timed-Sunset window, ongoing session sync moves to `dsh-session-sync` while ongoing external Skill discovery, auditing, and grafting moves to `dsh-skill-graft`.
- **Orthogonal composition**: Runs cleanly alongside `dsh-defend` / `dsh-security-pack` (prompt-injection & secret defense), `dsh-memento` (long-term memory), and `dsh-checkpoint-rewind` (three-state checkpoints) with zero service-key collisions.

## Development & License

```sh
npm test
```

> Automated unit, security, and Cordis forward-compat regression tests live in `test/v01-core.test.mjs` and `test/v02-v10-full.test.mjs` (34 tests); E2E & real-host smoke helpers live in `scripts/e2e-smoke.mjs` and `scripts/prepare-lab-smoke.mjs`.

Licensed under **Apache-2.0** (see [LICENSE](LICENSE)).
