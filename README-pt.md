<div align="center">

# dsh-skill-graft

**Runtime nativo para enxertar Agent Skills externos com segurança no DeepSeek Harness**

`v0.5.2` · `DSH ^0.4.1-alpha.1` · `Node ^24.22.3 || >=26.13.1` · `Zero Runtime Deps` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · **Português** · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> Compatibilidade: DSH `^0.4.1-alpha.1` (alinhado ao modo padrão PTC `run_code` e Cordis 4.3) · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · Cordis ID `perrylink-skill-graft` · Verificado em `dsh-v0.4.1-alpha.1` (2026-12-30)
<!-- /automd:compat -->

## Problema e objetivo

Colar `SKILL.md`, `skills.sh`, ClawHub, plugins do Claude Code ou regras `.mdc` do Cursor diretamente no prompt traz riscos de cadeia de suprimentos, truncamento de contexto, colisão de nomes e execução descontrolada de scripts. O `dsh-skill-graft` (Cordis ID `perrylink-skill-graft`) é um **plugin host sem dependências externas** para DSH `0.4.x` com **auditoria estática, adaptação PTC, fragmentação anti-truncamento, guardas monotônicas de sessão e graduação para bundle nativo**.

- **Zero poluição do projeto e restauração automática**: Salva lockfiles em `~/.dsh/skill-graft/dsh-skills-lock.json` (`0o600`) e snapshots em `~/.dsh/skill-graft/store/<sha256>/` (`0o700`), restaurando skills, níveis de confiança e aprovações ao reiniciar.
- **Portão Layer 1 e revalidação TOCTOU**: Regras `SEC-001`–`SEC-011` bloqueiam path traversal, fuga de symlinks, caracteres ocultos e downloads encadeados em shell; scripts exigem aprovação SHA-256, revalidam o hash antes de executar (`TOCTOU_HASH_MISMATCH`) e limpam variáveis sensíveis `DSH_*`.
- **Nunca sobrescreve skills nativas**: `GraftSkillProvider` (rank `250`) cede às integradas e renomeia colisões como `graft-<source>-<name>`.

## Arquitetura e fluxo de dados

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-skill-graft-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-skill-graft-flow-v5-light.svg">
  <img alt="Fluxo de arquitetura do dsh-skill-graft" src="docs/assets/dsh-skill-graft-flow-v5-light.svg" width="100%">
</picture>

1. **Auditoria e admissão (`Audit & Admit`)**: `/graft add <spec>` ingere `local:`, `github:`, `skills.sh:`, `/.well-known/skills/`, `clawhub:` e `.mdc` via varredura estática Layer 1 para o repositório v2 SHA-256 e lockfile atômico.
2. **Normalização e roteamento (`Normalize & Route`)**: Fragmenta textos acima de `6,000` caracteres, adapta o modo PTC `run_code` e posiciona regras `.mdc` em slots KV-Cache duplos (`order: 130` / `260`) mais a âncora `<active_grafted_skills>` (`order: 265`).
3. **Execução controlada (`Guard & Run`)**: Ativa `ctx.tools.guard()` por sessão para `disallowed-tools`; executa `graft_run_script` com aprovação SHA-256 + revalidação TOCTOU + ambiente mínimo; isola `context: fork` em subagentes somente leitura `graft_run_forked`.
4. **Telemetria e graduação nativa**: Persiste uso de 7 dias em `telemetry.json` e compila skills frequentes em plugins `dsh.bundle` nativos via `/graft graduate <name> <outDir>`.

<!-- automd:compatible-skills -->
> Auditoria automatizada e verificação E2E em sandbox em **311 repositórios externos**: **278 compatíveis (89.4%)**, com **18,354+ skills individuais** admitidas com segurança. Catálogo completo em [docs/COMPATIBLE_SKILLS.md](docs/COMPATIBLE_SKILLS.md).
<!-- /automd:compatible-skills -->

## Início rápido

### 1. Instalar o plugin

```bash
dsh plugin --profile web add dsh-skill-graft
```

### 2. Verificar montagem

```powershell
dsh --profile web --dump-config | Select-String -Pattern 'id: perrylink-skill-graft' -Context 0,3
```

### 3. Primeiro comando de teste

Experimente na sua sessão:
> Execute `/graft add local:<seu-diretorio-skill>` para auditar e importar um `SKILL.md` / `.mdc` local, inspecione com `/graft info <name>` ou pesquise com `graft_search`.

Remover: `dsh plugin --profile web remove dsh-skill-graft`.

## Capacidades e limites de segurança

| Tipo de entrada | Nome | Mecanismo de segurança e finalidade |
| :--- | :--- | :--- |
| Comando slash | `/graft add \| list \| info \| update` | Descoberta multiorigem e extração segura (remove `hooks`/`bin` do Claude; coloca `install` do ClawHub em quarentena) |
| Comando slash | `/graft audit \| trust \| deactivate \| remove \| gc \| graduate` | Auditoria Layer 1, ajuste de confiança, liberação de `tools.guard`, coleta de lixo GC e graduação `dsh.bundle` |
| Ferramenta agente | `graft_search` / `graft_read_section` / `graft_inspect` | Busca BM25 sem dependências (exclui quarentena), leitura segura contra path traversal com `recoveryHint`, auditoria local |
| Ferramenta agente | `graft_run_script` / `graft_run_forked` | Aprovação SHA-256 + revalidação TOCTOU pré-execução + limpeza `DSH_*`; subagente somente leitura para `context: fork` |

Arquitetura completa e modelo de ameaças: [ARCHITECTURE.md](ARCHITECTURE.md) e [SECURITY.md](SECURITY.md).

## Configuração

| Chave | Padrão | Descrição |
| :--- | :--- | :--- |
| `dshHome` | `$DSH_HOME` ou `~/.dsh` | Diretório raiz do repositório por conteúdo e lockfile padrão |
| `lockfilePath` | `<dshHome>/skill-graft/dsh-skills-lock.json` | Caminho personalizado do lockfile; defina `null` ou `false` para desativar persistência em disco |
| `telemetryPath` | `<dirname(lockfilePath)>/telemetry.json` | Caminho da telemetria de 7 dias; defina `null` ou `false` para manter apenas em memória |
| `storeRoot` | `<dshHome>/skill-graft/store` | Diretório de snapshots endereçados por conteúdo (`0o700`) |
| `autoHydrate` | `true` | Restaurar automaticamente skills e níveis de confiança do lockfile ao iniciar |
| `projectionStateSchema` | `undefined` | Schema Zod opcional para registrar um redutor persistente em `ctx.sessionProjections` |
| `volatileConfig.defaultTimeoutMs` | `30000` | Tempo limite padrão (ms) para buscas remotas e aprovações de scripts |
| `volatileConfig.catalogBudgetChars` | `8000` | Orçamento de caracteres para o índice do catálogo de skills |
| `volatileConfig.graduationCallThreshold7d` | `20` | Limite de invocações em 7 dias para sugerir graduação nativa |
| `volatileConfig.graduationScriptThreshold7d` | `10` | Limite de execuções de scripts em 7 dias para sugerir graduação nativa |

Definições completas de tipos em [types.d.ts](types.d.ts).

## Desenvolvimento e licença

```bash
# Executar todos os testes unitários e sincronização dos 11 READMEs
npm run check

# Executar teste de fumaça E2E
npm run test:e2e
```

- **Requisitos**: Node `^24.22.3 || >=26.13.1`, DSH `^0.4.1-alpha.1`
- **Capacidades declaradas**: `fs:read`, `fs:write`, `subprocess`, `network:egress`, `credentials:read`, `system-prompt:write`, `tools:register`
- **Licença**: [Apache-2.0](LICENSE)
