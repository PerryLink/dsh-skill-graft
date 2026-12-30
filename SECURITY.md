# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| 0.2.x | Yes |
| 0.1.x | Yes |

## Trust Boundary Disclosure

`dsh-skill-graft` runs inside the DeepSeek Harness (DSH) host process under the user's OS account. Static scanning (`SEC-001`–`SEC-105`), `quarantined` defaults, minimal environment scrubbing, and `ctx.sandbox` (which confines subprocess file writes, not OS-level network egress) reduce supply-chain and prompt-injection risk, but do not constitute an OS-level network firewall or a formal safety proof for third-party skills or scripts.

External endpoints contacted only on explicit user import (`/graft add`):
- GitHub (`github.com`) via isolated shallow `git clone` (`GIT_CONFIG_NOSYSTEM=1`, strict owner/repo/ref allowlists, `--` separator)
- ClawHub (`clawhub.ai`) manifest API (install directives stripped, never executed)
- User-supplied `/.well-known/skills/` HTTPS endpoints

No session transcripts or host credentials are forwarded to external endpoints.

`dsh.capabilities` includes `system-prompt:write` and `dsh.labels` includes `prompt-modification` strictly for append-only `ctx.systemPrompt.context` injection of `globs`-matched passive `.mdc` project rules and compact active-skill compaction anchors; the plugin never overwrites the base system prompt prefix or `AGENTS.md`.

### Subprocess Command & Argument Boundaries (DSC-16 / C-16.3)

Both subprocess call sites (`src/runner/script-runner.mjs` and `src/importers/remote.mjs`) prefer DSH `ctx.subprocess.spawn` and fall back to `node:child_process.execFile` (never `exec` / shell interpolation):
1. `src/runner/script-runner.mjs`: fixed interpreter allowlist (`python3`/`python`, `node`, `bash`, `pwsh`/`powershell.exe`), `realpath`-verified script containment strictly inside `<skillDir>/scripts/`, explicit SHA-256 human approval via `ctx.userQuestions.ask`, and scrubbed environment variables (`DSH_*` and host API secrets stripped).
2. `src/importers/remote.mjs`: fixed `git` executable with explicit argument arrays (`clone --depth 1 --`, `init`, `fetch --depth 1 --`, `checkout`, `rev-parse`), strict regex validation on `owner`/`repo`/`ref`, `GIT_CONFIG_NOSYSTEM=1`, `GIT_CONFIG_GLOBAL=/dev/null`, and `GIT_TERMINAL_PROMPT=0`.

## Reporting a Vulnerability

Please report security issues privately via GitHub Security Advisories in this repository rather than opening a public issue. Include the `dsh-skill-graft` version, DSH host version, impact, and a minimal reproduction.

- First response target: within 7 days
- Coordinated disclosure window: 90 days
