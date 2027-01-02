# Changelog

All notable changes to `dsh-skill-graft` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.5.2] - 2027-01-02

- Docs: standardize the 11-language READMEs, market docs, and documentation gate.
- Release: patch version bump.

## [0.5.1] - 2026-12-31

### Security

- Expand the foreign-tool deny mapping to cover addon write/network/exec tools and re-verify approved script SHA-256 hashes before execution (TOCTOU protection).

### Changed

- Standardize 11-language READMEs and add the 11-language README sync gate.

## [0.5.0] - 2026-12-31

### Added

- **GitHub repo-root staging & sparse clone speedup (`remote.mjs`)**: Added `stageRepoRootSkill` for root-level `SKILL.md` repos (excluding `.github/`/`docs/`/`demo/`/`tests/`, root meta docs like `README.md`/`Dockerfile`, nested sub-skills, and `>= 1 MiB` showcase media while keeping `SKILL.md`/`references/`/`scripts/`/`node_modules/`/symlinks under full Layer 1 audit); switched clones to `-c core.longpaths=true --depth 1 --single-branch --no-tags` with `--filter=blob:none --sparse` for subpaths.
- **Verified external skills catalog (`docs/COMPATIBLE_SKILLS.md`)**: Published the 278/311 (89.4%, 18,354 admitted skills, 0 gaps) sandbox-verified compatible external Agent Skills catalog and linked it across all 5 language READMEs.

### Fixed

- **Graduation hooks hint (`frontmatter.mjs`)**: `DROPPED_FIELD_HINTS.hooks` now points to `dsh-agent-graft` instead of the removed `dsh-agent-bridge`.
- **Supply-chain security gate hardening & `SEC-011` disambiguation**: Upgraded credential-path reads (`~/.ssh`, `%USERPROFILE%`, `$env:USERPROFILE`, `/etc/passwd`), process substitution (`<(...)`), `eval "$(curl ...)"`, download-then-execute, and pipe-to-interpreter (`python`/`node`) to hard `error` blocks; assigned dedicated rule ID `SEC-011` to credential-path exfiltration (avoiding collision with `SEC-007` file-count limit); added `isKnownNonExecutableBinary` magic-header detection (`%PDF-`/PNG/JPEG/GIF/WebP/WOFF) to prevent false-positive `SEC-001` hits on compressed binary streams while preserving `SEC-010` and text-rule enforcement.
- **Direct-config containment & audit (P0-08)**: Anchored `references/` reads, `entryFile` loading, and script resolution at the skill-root realpath with `path.relative` containment, so junctions/symlinks cannot escape; `apply({entries})` now reuses the Layer 1 audit (error findings block load/execution) while preserving explicit/lockfile trust tiers and audit recovery after repair.
- **Rule dedup & chunking correctness (P1-03/P1-04/P1-05)**: Added NFKC folding plus CJK unigram/bigram tokenization and discovery `sourceKind` aliases (`cursor-mdc`/`trae-rule`/`windsurf-rule` and related) with calibrated CJK similarity; made section chunking fence-aware (```` / `~~~`, nested fences, `####`/headingless fallback, surrogate-safe slicing); and generated graduation `package.json#files` from artifacts actually written (with a pack-existence gate) so `.mdc` + scripts bundles no longer declare a missing `SKILL.md`.

## [0.4.0] - 2026-12-31

### Added

- **Skills over MCP and importer wave (v0.4.0)**: Added `skill://` MCP skill discovery/fetch and `/graft mcp`, external manifest importers (Gemini extension / Pi package), and semantic cross-source rule dedup (`src/importers/mcp-skills.mjs`, `src/importers/external-manifests.mjs`, `src/normalizer/frontmatter.mjs`).

### Fixed

- **Windows Git subprocess compatibility (`buildGitEnv`)**: Set `GIT_CONFIG_GLOBAL` to an empty string on `win32` (preventing Git for Windows `EINVAL` on `\\.\nul`) and preserve non-credentialed proxy variables (`HTTP_PROXY`/`HTTPS_PROXY`/`NO_PROXY`/`ALL_PROXY` without `@`) while continuing to scrub secrets.
- **ClawHub API v1 live resolution & transient retry (`importFromClawHub`)**: Resolve canonical `/api/v1/skills/{slug}` (with 404 fallback to legacy `{owner}/{slug}`), fetch `SKILL.md` via `/file?path=SKILL.md` when not inline, send explicit `User-Agent`/`Accept` headers, and retry transient TLS/socket/429/5xx errors (`ECONNRESET`, `ETIMEDOUT`, `UND_ERR_CONNECT_TIMEOUT`) with abort-aware backoff.
- **Monorepo root + nested sub-skill discovery (`discoverNestedSkills`)**: Continue descending child directories when `SKILL.md` exists at repo root (`depth === 0`) so monorepo root docs do not shadow nested sub-skills, while still stopping recursion inside `depth >= 1` skill directories.
- **Same-repo multi-harness duplicate resolution & Windows cleanup resilience (`remote.mjs`)**: Added `admitDiscoveredBatch` to score and select the richest safe copy (preferring `references/`, `scripts/`, higher file count, and canonical paths) when a repository mirrors the same skill name across multiple agent directories, preventing sparser mirrors from overwriting richer lockfile entries; added `maxRetries: 5, retryDelay: 200` on temporary staging directory cleanup to handle Windows `.git\shallow.lock` `EBUSY`.

## [0.2.2] - 2026-12-30

### Fixed

- Release metadata and changelog entry for the OIDC trusted-publishing release.

## [0.2.0] - 2026-12-30

### Added

- **Cordis 4.3 & upstream `4.0.0-rc.17` (#518) forward compatibility**: Exported static disjoint `inject = []`, `provide = ['perrylinkSkillGraft']`, and zero-dependency synchronous Standard Schema V1 `schema` (`graftConfigSchema`); added dual-track `provideServiceCompat` (supporting both DSH 4.3 imperative `ctx.provide(name, service)` and upstream `rc.17+` fiber-owned slot fallback via `ctx.set`), `ctx.fiber.signal` synchronous cancellation (`CANCELLED`) across `remote.mjs`, `script-runner.mjs`, and `fork-runner.mjs`, non-`Error` rejection formatting (`toErrorMessage`), and host `Volatile<T>` config bridging.
- **Dual-layer KV-cache `.mdc` injection & compaction-resilient skill anchor**: Split passive `.mdc` rules into a static prefix slot (`order: 130` for `alwaysApply`) and a dynamic tail slot (`order: 260` for `globs`), and added an `order: 265` `<active_grafted_skills>` slot preserving active skills, `disallowed-tools`, and unread chunked sections across context compaction.
- **Zero-dependency BM25 `graft_search` (EN + CJK) & actionable `recoveryHint` envelopes**: Replaced substring search in `graft_search` with field-weighted BM25 (`src/search/bm25.mjs`), and added `recoveryHint` recovery guidance to `graft_read_section` and `graft_run_script` error payloads.
- **Session-scoped `tools.guard` isolation & live `.mdc` file tracking**: `disallowed-tools` guards now merge global and per-session scopes (`extractSessionKey`), automatically bind real DSH `skill` tool activations to the active session with bounded LRU (`128` sessions), and normalize Windows/POSIX absolute file paths against `projectDir` for live `.mdc` glob matching.
- **New slash subcommands & quote-aware CLI parsing**: Added `/graft info <name>`, `/graft update [name]`, `/graft deactivate [name]`, and `--mask` flag on `/graft graduate`; `tokenizeCommandArgs` now handles quoted Windows/POSIX paths with spaces.
- **Runnable graduated plugins**: `/graft graduate <name> <outDir>` copies bundled `scripts/` and `SKILL.md` into the generated `dsh.bundle`, emitting an executable `src/index.mjs` using `ctx.subprocess.spawn` (with `execFile` fallback, `.ps1` support, and scrubbed env). Non-masking by default unless `--mask` is passed.
- **Persistent 7-day telemetry & atomic file writes**: `createSkillTelemetry` and `writeLockfile` now use serialized atomic `.tmp` + `rename` writes (`writeFileAtomic`) to prevent concurrent JSON corruption.
- **Architecture diagrams & `C-16.3` boundary documentation**: Added light and dark PerryLink-style SVG architecture diagrams (`docs/assets/dsh-skill-graft-flow-v5-light.svg` / `dark.svg`) and documented subprocess command/argument boundaries in `SECURITY.md`.

### Fixed

- **P0 `tools.guard` global/session bypass & stale candidate cache**: Fixed global-scope activations being skipped when tool executions carried a session ID, and included `modelInvocable`, `chunked`, and `disallowedTools` in `GraftSkillProvider` cache fingerprints.
- **P0 `globToRegex` `**` matching bug**: Fixed double-star placeholder expansion so patterns like `src/**` match arbitrarily nested paths across Windows and POSIX separators.
- **P1 GitHub importer hardening & `ctx.subprocess` routing**: Added strict allowlist validation on `owner`/`repo`/`ref`, `--` flag terminators, safe relative `subpath` containment, 40-char SHA `git fetch --depth 1`, and host `ctx.subprocess.spawn` routing with `execFile` fallback.
- **YAML frontmatter arrays & multiline blocks**: Zero-dependency frontmatter parser now supports multiline indented `- item` lists (`disallowed-tools`, `globs`), inline `[a, b]` arrays, and `|` / `>` folded block scalars (`description`).
- **Headingless long-doc chunking & cold `readSection` cache**: `chunkSkillBody` falls back to 3,500-char paragraph/window chunking for headingless documents exceeding 6,000 chars; `readSection` self-heals on cold cache misses via `await list()`.
- **Supply-chain rule hardening (`SEC-003` & `SEC-101`)**: Leading UTF-8 BOM (`\uFEFF` at index 0) no longer causes false-positive quarantine, while mid-file `\uFEFF` still triggers `SEC-101`; `SEC-003` now blocks PowerShell `iwr`/`irm`/`Invoke-WebRequest | iex`, backtick-continued PowerShell pipes, `powershell -enc`, `base64 -d | sh`, and backslash-continued multiline `curl \ | sh`.
- **Windows script runner environment & `C-11.5` static declaration hygiene**: `buildScrubbedEnv` preserves `SystemRoot`, `COMSPEC`, and `PATHEXT` on `win32`; added direct `ctx.tools.register(...)` / `ctx.systemPrompt.context(...)` call sites inside `withOptionalService` to satisfy `dsh-standards` `C-11.5`.
- **Zero-dep `sessionProjections` honesty**: Only registers with `ctx.sessionProjections` when `config.projectionStateSchema` is explicitly provided by the host/caller.
- **Direct `.mdc` directory import & runtime verification (`DSC-14`)**: Added `discoverMdcFiles` in `local-agents.mjs` / `remote.mjs` and filename-based `.mdc` naming in `store.mjs` so directories containing standalone `.mdc` rules import cleanly; verified `34/34` unit tests, `8/8` E2E smoke checks (`scripts/e2e-smoke.mjs`), `dsh-standards --scope entry --entry-claim runtime` (`DSC-14` / `DSH-ENTRY runtime` PASS), and real DSH `0.4.1-alpha.1` `web` profile PTC smoke.
- **Mixed `SKILL.md` + `.mdc` discovery, Windows git env, and `/graft gc`**: `importFromSource` and `importFromGitHub` now discover both `SKILL.md` and `.mdc` rules in mixed repositories without skipping `.mdc`; `buildGitEnv` preserves Windows SSL/temp essentials (`SystemRoot`/`WINDIR`/`COMSPEC`/`PATHEXT`/`TEMP`/`TMP`) while scrubbing secrets; added `/graft gc [--dry-run]` (`gcOrphanStoreDirs`) to safely prune unreferenced 64-hex store snapshots; broadened `@deepseek-ai/cordis` peer range to `>=4.2.0 <5.0.0`, recorded `dsh.standards.entry.status: "runtime"`, and added `npm run test:e2e` to GitHub CI.

## [0.1.0] - 2026-12-30

### Added

- Cordis 4.3 `GraftSkillProvider` (rank `250`) with fault isolation, 150ms debounced invalidation, and automatic collision disambiguation (`graft-<source>-<name>`).
- Lenient `SKILL.md` and Cursor `.mdc` frontmatter normalizer, variable expansion (`${CLAUDE_SKILL_DIR}`, `${CLAUDE_PLUGIN_ROOT}`, `${CLAUDE_PROJECT_DIR}`, `${user_config.*}`, `$ARGUMENTS`), lossy-field reporting (`droppedFields`), and six-archetype routing.
- PTC-first adaptation (`run_code` SDK mapping footer) and anti-truncation section chunking (`> 6,000` chars split into `<= 4,000`-char TOC + on-demand `graft_read_section`, plus contained `references/` reads blocking `../` traversal).
- Layer 1 supply-chain security gate (`SEC-001`–`SEC-010`), `quarantined` isolation (`modelInvocable: false`), content-addressed store (`0o700`), and `skills.sh` v2-compatible folder SHA-256 lockfile (`0o600`) defaulting to `~/.dsh/skill-graft/dsh-skills-lock.json` with cold-restart auto-hydration.
- Multi-source importers for `local:`, `github:` (`GIT_CONFIG_NOSYSTEM=1` + 40-char commit pinning), `skills.sh:`, `/.well-known/skills/`, ClawHub (stripping install hooks), Cursor `.mdc`, and Claude Code plugin safe unpacking.
- Monotonic `ctx.tools.guard()` for `disallowed-tools`, synchronous `ctx.sessionProjections` cold-recovery folder, `ctx.systemPrompt.context` glob-based `.mdc` passive rule injection, SHA-256 approval-gated `graft_run_script` with `DSH_*` env scrubbing and LEV-7 background Jobs, isolated read-only `graft_run_forked`, and `/graft graduate` native `dsh.bundle` compiler.
- Full 5-language READMEs (`zh-CN`, `en`, `es`, `pt`, `hi`) and 17 automated unit & security regression tests verified on DSH `0.4.1-alpha.1` (`lab` + `web` 5-step smoke).
