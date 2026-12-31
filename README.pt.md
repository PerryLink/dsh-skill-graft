# dsh-skill-graft

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-3366CC?style=flat-square&labelColor=2B3245)](LICENSE)
[![DSH plugin](https://img.shields.io/badge/dsh--plugin-✅-green)](https://github.com/topics/dsh-plugin)
[![Node](https://img.shields.io/badge/node-%5E24.22.3%20%7C%7C%20%3E%3D26.13.1-339933?style=flat-square&labelColor=2B3245)](#compatibilidade)

**Enxerte ecossistemas externos de Agent Skills no DeepSeek Harness com segurança — auditoria de cadeia de suprimentos, adaptação PTC, fragmentação antitruncamento, guardas rígidas de ferramentas e graduação para plugin nativo.**

<!-- automd:compat -->
> Compatibilidade: DSH `^0.4.1-alpha.1` (alinhado ao modo PTC `run_code` padrão e Cordis 4.3) · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · Cordis ID `perrylink-skill-graft` · Última verificação `dsh-v0.4.1-alpha.1` (2026-12-30) · Plugin comunitário, sem afiliação com a DeepSeek
<!-- /automd:compat -->

[简体中文](README.md) · [English](README.en.md) · [Español](README.es.md) · [Português](README.pt.md) · [हिन्दी](README.hi.md)

```sh
dsh plugin --profile web add dsh-skill-graft
```

> **Checklist dos primeiros 5 minutos**: (1) Zero configuração inicial — o lockfile é salvo por padrão em `~/.dsh/skill-graft/dsh-skills-lock.json` (`0o700`/`0o600`), sem poluir a raiz do seu projeto; (2) skills externos com alertas estáticos de alto risco entram automaticamente em `quarantined` (`modelInvocable: false`), e scripts exigem cartão de aprovação SHA-256 com remoção de variáveis `DSH_*`; (3) reinicializações a frio restauram automaticamente todos os skills, níveis de confiança e aprovações.

### O que testar primeiro após instalar

> Execute `/graft add local:<diretorio-do-skill>` para auditar e importar um `SKILL.md` ou `.mdc` local, depois `/graft info <name>` para ver auditoria, fragmentação e telemetria, ou peça ao modelo para chamar `graft_search`.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-skill-graft-flow-v5-dark.svg">
  <img alt="Fluxo de arquitetura do dsh-skill-graft" src="docs/assets/dsh-skill-graft-flow-v5-light.svg" width="100%">
</picture>

## O que é

`dsh-skill-graft` é um plugin ESM host-side sem dependências de terceiros para o DeepSeek Harness (DSH) `0.4.x`. Ele traz skills externos — GitHub, `skills.sh`, `/.well-known/skills/`, ClawHub, Claude Code (incluindo pacotes de plugins) e regras `.mdc` do Cursor — para o runtime nativo do DSH de forma segura e determinística.

**Divisão clara de responsabilidades: o isolamento de execução fica com o sandbox oficial, a defesa geral contra prompt injection e vazamento de segredos fica com `dsh-defend` / `dsh-security-pack`, e a admissão, adaptação PTC, fragmentação e graduação de skills externos ficam com este pacote.**

Ele nunca sobrescreve o prefixo do system prompt, nunca oculta skills nativos do DSH (colisões são renomeadas automaticamente para `graft-<source>-<name>`) e não adiciona uma Web UI paralela, reutilizando Skills nativos, ferramentas PTC, comandos `/` e cartões de aprovação.

## Início rápido em 3 passos

### 1. Instalação

```sh
# Via npm (recomendado após publicação)
dsh plugin --profile web add dsh-skill-graft

# Ou a partir de um diretório local (desenvolvimento / verificação)
dsh plugin --profile web add D:\DSHproject\repos\dsh-skill-graft --ignore-scripts
```

### 2. Configuração mínima (funciona sem configuração)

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

### 3. Verificação e remoção

```sh
# macOS / Linux
dsh --profile web --dump-config | grep -A3 'id: perrylink-skill-graft'

# Windows PowerShell
dsh --profile web --dump-config | Select-String -Pattern 'id: perrylink-skill-graft' -Context 0,3

# Remover: dsh plugin --profile web remove dsh-skill-graft
```

### Instalar pelo DSH Desktop Marketplace

Todos os plugins PerryLink podem ser encontrados no marketplace integrado do DSH Desktop: **Marketplace → Sources → Add Source → colar** `https://perrylink-dsh-catalog.perrylink.workers.dev/catalog-source.json` **→ Selecionar**.

## Recursos principais

- **Descoberta multifonte e desempacotamento seguro**: Descobre `**/SKILL.md` aninhados (profundidade `<= 4`) e `.cursor/rules/*.mdc`; desempacota plugins do Claude Code extraindo apenas `skills/` e `commands/`; isola clones do GitHub com listas de permissão estritas, `GIT_CONFIG_NOSYSTEM=1` e SHA de 40 caracteres; remove `install`/`postinstall` do ClawHub e força quarentena.
- **Portão Camada 1 e lockfile v2 atômico**: Executa `SEC-001`–`SEC-011` (bloqueando path traversal, symlinks, caracteres Unicode ocultos, `curl \ | sh`, PowerShell `iwr/irm | iex` / `-enc` e `base64 -d | sh`); grava lockfile e telemetria atomicamente via `writeFileAtomic`.
- **Busca BM25 (EN/CJK), PTC e fragmentação antitruncamento**: `graft_search` usa BM25 ponderado sem dependências; adapta `run_code` com `tools.*`; fragmenta documentos acima de `6.000` caracteres e retorna `recoveryHint` acionáveis em falhas de `graft_read_section` / `graft_run_script`.
- **Guarda por sessão, `.mdc` em dupla camada KV-Cache e âncora anticompressão**: `ctx.tools.guard()` une escopos global e por sessão; divide `.mdc` em prefixo estático (`order: 130`) e cauda dinâmica (`order: 260`), inclui `<active_grafted_skills>` (`order: 265`) e compatibilidade antecipada com Cordis `4.0.0-rc.17` (`provide` dual, Standard Schema V1 `schema`, cancelamento `fiber.signal` sem vazamento).
- **Aprovação SHA-256 de scripts e runner `fork` isolado**: `graft_run_script` valida contenção `realpath` em `scripts/`, exige cartão de aprovação com SHA-256 e contagem regressiva, limpa variáveis `DSH_*` e suporta Jobs LEV-7; `graft_run_forked` executa skills `context: fork` em subagente isolado somente leitura.
- **Graduação para plugin nativo**: Com telemetria de 7 dias e extração de flags CLI, compila skills de script frequentes em um `dsh.bundle` independente de DSH `0.4.x`.

## Comandos e ferramentas

| Superfície | Nome | Concorrência / Aprovação | Finalidade |
| --- | --- | --- | --- |
| Comando `/` | `/graft add <spec>` | Grava lockfile | Audita e importa de `local:`, `github:`, `skills.sh:`, `/.well-known/skills/` ou `clawhub:` (suporta caminhos entre aspas com espaços) |
| Comando `/` | `/graft list` | Somente leitura | Lista skills enxertados, arquétipo, nível de confiança e fragmentação |
| Comando `/` | `/graft info <name>` | Somente leitura | Exibe origem, fragmentação, ferramentas bloqueadas, campos descartados e telemetria de 7 dias |
| Comando `/` | `/graft update [name]` | Grava lockfile | Reaudita e atualiza um ou todos os skills enxertados |
| Comando `/` | `/graft deactivate [name]` | Em memória | Libera as restrições ativas de `tools.guard` |
| Comando `/` | `/graft audit <dir>` | Somente leitura | Executa auditoria estática Camada 1 e SHA-256 v2 em diretório local |
| Comando `/` | `/graft trust <name> <tier>` | Grava lockfile | Atualiza em tempo real o nível de confiança (`quarantined` / `sandboxed` / `trusted`) |
| Comando `/` | `/graft remove <name>` | Grava lockfile | Remove um skill enxertado, libera a guarda e atualiza o lockfile |
| Comando `/` | `/graft graduate <name> <outDir> [--mask]` | Grava disco | Compila um skill frequente (com `scripts/`) em um `dsh.bundle` executável de DSH `0.4.x`; `--mask` oculta o enxertado |
| Ferramenta | `graft_search` | Segura em paralelo | Busca skills enxertados (exclui `quarantined` por padrão) |
| Ferramenta | `graft_read_section` | Segura em paralelo | Lê seções por `sectionId` ou documentos contidos em `references/` |
| Ferramenta | `graft_inspect` | Segura em paralelo | Executa auditoria Camada 1 e cálculo de hash em diretório local |
| Ferramenta | `graft_run_script` | Não concorrente · Aprovação | Executa script aprovado por SHA-256 em `scripts/` com ambiente limpo |
| Ferramenta | `graft_run_forked` | Segura em paralelo | Executa skill `context: fork` em subagente isolado somente leitura |

## Segurança e compatibilidade

- **Limites**: Plugins do DSH compartilham processo com o host; `ctx.sandbox` restringe escrita em disco, mas não atua como firewall de rede do SO. Veja [SECURITY.md](SECURITY.md) e [ARCHITECTURE.md](ARCHITECTURE.md).
- **Capacidades declaradas**: `fs:read`, `fs:write`, `subprocess`, `network:egress`, `credentials:read`, `system-prompt:write`, `tools:register` e rótulo `prompt-modification` (usado estritamente para anexar regras passivas `.mdc` via `globs`).
- **Compatibilidade**: DSH `^0.4.1-alpha.1` (`DSC-14` `DSH-ENTRY runtime` PASS, 31 testes de regressão e suíte E2E `scripts/e2e-smoke.mjs`), Cordis 4.3 + compatibilidade `4.0.0-rc.17`, Node.js `^24.22.3 || >=26.13.1`, Windows / macOS / Linux.

<!-- automd:compatible-skills -->
### Skills externos compatíveis verificados (278/311 repositórios, 89.4%)

Verificação automatizada em sandbox em **311 repositórios externos deduplicados**: **278 repositórios compatíveis (89.4%; 89.4% excluindo timeouts)** e **18,354+ skills admitidos** com zero falhas de importação ou runtime.

- Repositórios em destaque: `github:mattpocock/skills` (39) · `github:obra/superpowers` (15) · `github:multica-ai/andrej-karpathy-skills` (2) · `github:DietrichGebert/ponytail` (15) · `github:anthropics/skills` (18) · `github:nextlevelbuilder/ui-ux-pro-max-skill` (13)
- Catálogo completo com comandos `/graft add`: [docs/COMPATIBLE_SKILLS.md](docs/COMPATIBLE_SKILLS.md)
<!-- /automd:compatible-skills -->

## Desenvolvimento e licença

```sh
npm test
```

Licenciado sob **Apache-2.0** (veja [LICENSE](LICENSE)).
