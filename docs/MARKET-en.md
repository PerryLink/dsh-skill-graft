# Skill Graft (`dsh-skill-graft`)

Native DSH 0.4.x runtime to safely graft external Agent Skills (`SKILL.md`, `skills.sh`, ClawHub, Claude Code, Cursor `.mdc`) with supply-chain static gates, section chunking, SHA-256 + TOCTOU script approval, and native bundle graduation.

## Trust & Resource Footprint

| Dimension | Specification |
| :--- | :--- |
| Runtime dependencies | Zero third-party runtime dependencies |
| Supply-chain gate | `SEC-001`–`SEC-011` static checks block path traversal, symlink escapes, hidden chars, and pipe-to-shell patterns |
| Script isolation | `graft_run_script` enforces SHA-256 approval + pre-exec TOCTOU hash re-check + `DSH_*` env scrubbing |
| Permission transparency | 7 declared capabilities strictly scoped to opt-in remote skill fetches, `~/.dsh/skill-graft/` content store (`0o700`), and approved scripts |
| Built-in protection | `GraftSkillProvider` (rank 250) never overrides built-in skills; collisions auto-disambiguate to `graft-<source>-<name>` |

![dsh-skill-graft architecture flow](docs/assets/dsh-skill-graft-flow-v5-light.svg)

## Why Graft Skills Through a Guarded Runtime

- **Battle-tested compatibility**: Verified across 311 deduplicated external repositories (278 passing, 89.4%, 18,354+ individual skills safely admitted in sandbox).
- **Chunking & KV-Cache alignment**: Bodies over 6,000 chars chunk automatically for on-demand `graft_search` / `graft_read_section`; `.mdc` rules split into KV-cache-friendly slots (`order: 130` / `260`).
- **Monotonic tool guards & graduation**: Skills declaring `disallowed-tools` enforce session-level `ctx.tools.guard()`; frequently used skills graduate to native `dsh.bundle` via `/graft graduate`.

## Quick Install

### Option 1: DSH Official Market (Recommended)

Open **Discover** in DeepSeek Harness, search for `dsh-skill-graft` or `Skill Graft`, click **Install**, and restart the profile when prompted.

### Option 2: CLI

```bash
dsh plugin --profile web add dsh-skill-graft
```

Run `/graft add local:<skill-dir>` in a session to audit and import a local `SKILL.md` or `.mdc`, then inspect details with `/graft info <name>`.

## Core Configuration

| Key | Default | Description |
| :--- | :--- | :--- |
| `dshHome` | `$DSH_HOME` or `~/.dsh` | Root directory for content-addressed store and lockfile |
| `lockfilePath` | `<dshHome>/skill-graft/dsh-skills-lock.json` | Lockfile path (`0o600`); set `false` to disable persistence |
| `autoHydrate` | `true` | Auto-restore grafted skills and trust levels on cold restart |
| `volatileConfig.catalogBudgetChars` | `8000` | Character budget for the skill catalog index |
| `volatileConfig.defaultTimeoutMs` | `30000` | Default timeout (ms) for remote fetches and script approvals |

## Security & Privacy Boundaries

- **Pre-admission static supply-chain gates**: Every external `SKILL.md`, `.mdc`, or package runs `SEC-001`–`SEC-011` checks blocking path traversal, symlink escapes, hidden characters, and pipe-to-shell commands.
- **SHA-256 approval & TOCTOU re-verification**: `graft_run_script` requires explicit SHA-256 approval before first execution, re-verifies the snapshot hash immediately before launch, and strips sensitive host `DSH_*` environment variables.
- **Scoped persistence & opt-in egress**: Content-addressed snapshots and lockfiles live solely under `~/.dsh/skill-graft/` (`0o700` / `0o600`), outbound fetches occur only on explicit remote `/graft add`, and built-in DSH skills are never overridden.
