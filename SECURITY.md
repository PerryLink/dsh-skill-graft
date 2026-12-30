# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| 0.1.x | Yes |

## Trust Boundary Disclosure

`dsh-skill-graft` runs inside the DeepSeek Harness (DSH) host process under the user's OS account. Static scanning (`SEC-001`–`SEC-105`), `quarantined` defaults, minimal environment scrubbing, and `ctx.sandbox` (which confines subprocess file writes, not OS-level network egress) reduce supply-chain and prompt-injection risk, but do not constitute an OS-level network firewall or a formal safety proof for third-party skills or scripts.

External endpoints contacted only on explicit user import (`/graft add`):
- GitHub (`github.com`) via isolated shallow `git clone` (`GIT_CONFIG_NOSYSTEM=1`)
- ClawHub (`clawhub.ai`) manifest API (install directives stripped, never executed)
- User-supplied `/.well-known/skills/` HTTPS endpoints

No session transcripts or host credentials are forwarded to external endpoints.

`dsh.capabilities` includes `system-prompt:write` and `dsh.labels` includes `prompt-modification` strictly for append-only `ctx.systemPrompt.context` injection of `globs`-matched passive `.mdc` project rules; the plugin never overwrites the base system prompt prefix or `AGENTS.md`.

## Reporting a Vulnerability

Please report security issues privately via GitHub Security Advisories in this repository rather than opening a public issue. Include the `dsh-skill-graft` version, DSH host version, impact, and a minimal reproduction.

- First response target: within 7 days
- Coordinated disclosure window: 90 days
