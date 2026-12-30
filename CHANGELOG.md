# Changelog

All notable changes to `dsh-skill-graft` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-30

### Added

- Cordis 4.3 `GraftSkillProvider` (rank `250`) with fault isolation, 150ms debounced invalidation, and automatic collision disambiguation (`graft-<source>-<name>`).
- Lenient `SKILL.md` and Cursor `.mdc` frontmatter normalizer, variable expansion (`${CLAUDE_SKILL_DIR}`, `${CLAUDE_PLUGIN_ROOT}`, `${CLAUDE_PROJECT_DIR}`, `${user_config.*}`, `$ARGUMENTS`), lossy-field reporting (`droppedFields`), and six-archetype routing.
- PTC-first adaptation (`run_code` SDK mapping footer) and anti-truncation section chunking (`> 6,000` chars split into `<= 4,000`-char TOC + on-demand `graft_read_section`, plus contained `references/` reads blocking `../` traversal).
- Layer 1 supply-chain security gate (`SEC-001`–`SEC-010`), `quarantined` isolation (`modelInvocable: false`), content-addressed store (`0o700`), and `skills.sh` v2-compatible folder SHA-256 lockfile (`0o600`) defaulting to `~/.dsh/skill-graft/dsh-skills-lock.json` with cold-restart auto-hydration.
- Multi-source importers for `local:`, `github:` (`GIT_CONFIG_NOSYSTEM=1` + 40-char commit pinning), `skills.sh:`, `/.well-known/skills/`, ClawHub (stripping install hooks), Cursor `.mdc`, and Claude Code plugin safe unpacking.
- Monotonic `ctx.tools.guard()` for `disallowed-tools`, synchronous `ctx.sessionProjections` cold-recovery folder, `ctx.systemPrompt.context` glob-based `.mdc` passive rule injection, SHA-256 approval-gated `graft_run_script` with `DSH_*` env scrubbing and LEV-7 background Jobs, isolated read-only `graft_run_forked`, and `/graft graduate` native `dsh.bundle` compiler.
- Full 5-language READMEs (`zh-CN`, `en`, `es`, `pt`, `hi`) and 17 automated unit & security regression tests verified on DSH `0.4.1-alpha.1` (`lab` + `web` 5-step smoke).
