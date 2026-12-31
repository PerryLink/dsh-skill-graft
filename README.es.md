# dsh-skill-graft

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-3366CC?style=flat-square&labelColor=2B3245)](LICENSE)
[![DSH plugin](https://img.shields.io/badge/dsh--plugin-✅-green)](https://github.com/topics/dsh-plugin)
[![Node](https://img.shields.io/badge/node-%5E24.22.3%20%7C%7C%20%3E%3D26.13.1-339933?style=flat-square&labelColor=2B3245)](#compatibilidad)

**Integra de forma segura ecosistemas externos de Agent Skills en DeepSeek Harness: auditoría de cadena de suministro, adaptación PTC, fragmentación antitruncamiento, guardas estrictas de herramientas y graduación a plugin nativo.**

<!-- automd:compat -->
> Compatibilidad: DSH `^0.4.1-alpha.1` (alineado con el modo PTC `run_code` predeterminado y Cordis 4.3) · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · Cordis ID `perrylink-skill-graft` · Última verificación `dsh-v0.4.1-alpha.1` (2026-12-30) · Plugin comunitario, sin afiliación con DeepSeek
<!-- /automd:compat -->

[简体中文](README.md) · [English](README.en.md) · [Español](README.es.md) · [Português](README.pt.md) · [हिन्दी](README.hi.md)

```sh
dsh plugin --profile web add dsh-skill-graft
```

> **Verificación rápida en 5 minutos**: (1) Cero configuración inicial: el archivo de bloqueo se guarda por defecto en `~/.dsh/skill-graft/dsh-skills-lock.json` (`0o700`/`0o600`) sin ensuciar la raíz de tu repositorio; (2) los skills externos con alertas estáticas de alto riesgo entran automáticamente en `quarantined` (`modelInvocable: false`), y los scripts exigen una tarjeta de aprobación SHA-256 con limpieza de variables `DSH_*`; (3) tras un reinicio en frío, el plugin restaura automáticamente todos los skills, niveles de confianza y aprobaciones.

### Qué probar primero tras instalar

> Ejecuta `/graft add local:<ruta-del-skill>` para auditar e importar un `SKILL.md` o `.mdc` local, luego `/graft info <name>` para revisar detalles de auditoría, fragmentación y telemetría, o pide al modelo llamar a `graft_search`.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-skill-graft-flow-v5-dark.svg">
  <img alt="Flujo de arquitectura de dsh-skill-graft" src="docs/assets/dsh-skill-graft-flow-v5-light.svg" width="100%">
</picture>

## Qué es

`dsh-skill-graft` es un plugin ESM de lado anfitrión con cero dependencias externas para DeepSeek Harness (DSH) `0.4.x`. Permite injertar de forma segura y determinista skills externos —GitHub, `skills.sh`, `/.well-known/skills/`, ClawHub, Claude Code (incluidos paquetes de plugins) y reglas `.mdc` de Cursor— en el entorno nativo de DSH.

**División clara de responsabilidades: el aislamiento de ejecución corresponde al sandbox oficial, la defensa general contra inyección de prompts y secretos a `dsh-defend` / `dsh-security-pack`, y la admisión, adaptación PTC, fragmentación y graduación de skills externos a este paquete.**

No sobrescribe el prefijo del system prompt, no eclipsa skills integrados de DSH (las colisiones se renombran automáticamente a `graft-<source>-<name>`) y no añade una interfaz Web duplicada: reutiliza directamente Skills nativos, herramientas PTC, comandos `/` y tarjetas de aprobación.

## Inicio rápido en 3 pasos

### 1. Instalación

```sh
# Desde npm (recomendado tras la publicación)
dsh plugin --profile web add dsh-skill-graft

# O desde una copia local (desarrollo / verificación)
dsh plugin --profile web add D:\DSHproject\repos\dsh-skill-graft --ignore-scripts
```

### 2. Configuración mínima (funciona sin configurar)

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

### 3. Verificación y desinstalación

```sh
# macOS / Linux
dsh --profile web --dump-config | grep -A3 'id: perrylink-skill-graft'

# Windows PowerShell
dsh --profile web --dump-config | Select-String -Pattern 'id: perrylink-skill-graft' -Context 0,3

# Desinstalar: dsh plugin --profile web remove dsh-skill-graft
```

### Instalar desde DSH Desktop Marketplace

Todos los plugins de PerryLink pueden explorarse en el marketplace integrado de DSH Desktop: **Marketplace → Sources → Add Source → pegar** `https://perrylink-dsh-catalog.perrylink.workers.dev/catalog-source.json` **→ Seleccionar**.

## Capacidades principales

- **Descubrimiento multifuente y desempaquetado seguro**: Detecta `**/SKILL.md` anidados (profundidad `<= 4`) y `.cursor/rules/*.mdc`; desempaqueta plugins de Claude Code extrayendo solo `skills/` y `commands/`; aísla clones de GitHub con listas blancas estrictas, `GIT_CONFIG_NOSYSTEM=1` y SHA de 40 caracteres; elimina `install`/`postinstall` de ClawHub y los aísla en cuarentena.
- **Compuerta Capa 1 y lockfile v2 atómico**: Ejecuta `SEC-001`–`SEC-011` (bloqueando path traversal, symlinks, caracteres Unicode ocultos, `curl \ | sh`, PowerShell `iwr/irm | iex` / `-enc` y `base64 -d | sh`); persiste lockfile y telemetría de forma atómica con `writeFileAtomic`.
- **Búsqueda BM25 (EN/CJK), PTC y fragmentación antitruncamiento**: `graft_search` utiliza BM25 ponderado sin dependencias; adapta el modo `run_code` con `tools.*`; fragmenta documentos de más de `6,000` caracteres y devuelve `recoveryHint` accionables en errores de `graft_read_section` / `graft_run_script`.
- **Guarda por sesión, `.mdc` en doble capa KV-Cache y ancla anticompresión**: `ctx.tools.guard()` combina ámbitos global y por sesión; divide `.mdc` en prefijo estático (`order: 130`) y cola dinámica (`order: 260`), añade `<active_grafted_skills>` (`order: 265`) y prepara compatibilidad directa con Cordis `4.0.0-rc.17` (`provide` dual, Standard Schema V1 `schema`, cancelación `fiber.signal` sin fugas).
- **Aprobación SHA-256 de scripts y ejecución aislada `fork`**: `graft_run_script` valida contención `realpath` dentro de `scripts/`, muestra tarjeta de aprobación con SHA-256 y cuenta atrás, limpia variables `DSH_*` y soporta trabajos en segundo plano LEV-7; `graft_run_forked` ejecuta skills `context: fork` en un subagente aislado de solo lectura.
- **Graduación a plugin nativo**: Con telemetría de 7 días y extracción de banderas CLI, compila skills de script frecuentes en un `dsh.bundle` independiente de DSH `0.4.x`.

## Comandos y herramientas

| Superficie | Nombre | Concurrencia / Aprobación | Función |
| --- | --- | --- | --- |
| Comando `/` | `/graft add <spec>` | Escribe lockfile | Audita e importa desde `local:`, `github:`, `skills.sh:`, `/.well-known/skills/` o `clawhub:` (soporta rutas entre comillas con espacios) |
| Comando `/` | `/graft list` | Solo lectura | Lista skills injertados, arquetipo, nivel de confianza y fragmentación |
| Comando `/` | `/graft info <name>` | Solo lectura | Muestra origen, fragmentación, herramientas bloqueadas, campos omitidos y telemetría de 7 días |
| Comando `/` | `/graft update [name]` | Escribe lockfile | Vuelve a auditar y actualizar uno o todos los skills injertados |
| Comando `/` | `/graft deactivate [name]` | En memoria | Libera las restricciones activas de `tools.guard` |
| Comando `/` | `/graft audit <dir>` | Solo lectura | Ejecuta auditoría estática Capa 1 y calcula SHA-256 v2 en un directorio local |
| Comando `/` | `/graft trust <name> <tier>` | Escribe lockfile | Actualiza en caliente el nivel de confianza (`quarantined` / `sandboxed` / `trusted`) |
| Comando `/` | `/graft remove <name>` | Escribe lockfile | Elimina un skill injertado, libera su guarda y actualiza el lockfile |
| Comando `/` | `/graft graduate <name> <outDir> [--mask]` | Escribe disco | Compila un skill frecuente (con `scripts/`) en un `dsh.bundle` ejecutable de DSH `0.4.x`; `--mask` oculta la entrada injertada |
| Herramienta | `graft_search` | Segura en paralelo | Busca skills injertados (excluye `quarantined` por defecto) |
| Herramienta | `graft_read_section` | Segura en paralelo | Lee secciones por `sectionId` o archivos contenidos en `references/` |
| Herramienta | `graft_inspect` | Segura en paralelo | Ejecuta auditoría Capa 1 y hash SHA-256 sobre un directorio local |
| Herramienta | `graft_run_script` | No concurrente · Aprobación | Ejecuta un script aprobado por SHA-256 en `scripts/` con entorno limpio |
| Herramienta | `graft_run_forked` | Segura en paralelo | Ejecuta un skill `context: fork` en un subagente aislado de solo lectura |

## Seguridad y compatibilidad

- **Límites**: Los plugins de DSH comparten proceso con el anfitrión; `ctx.sandbox` restringe escritura en disco, no actúa como firewall de red a nivel de SO. Consulta [SECURITY.md](SECURITY.md) y [ARCHITECTURE.md](ARCHITECTURE.md).
- **Capacidades declaradas**: `fs:read`, `fs:write`, `subprocess`, `network:egress`, `credentials:read`, `system-prompt:write`, `tools:register` y etiqueta `prompt-modification` (usada exclusivamente para añadir reglas pasivas `.mdc` según `globs`).
- **Compatibilidad**: DSH `^0.4.1-alpha.1` (`DSC-14` `DSH-ENTRY runtime` PASS, 31 pruebas de regresión y suite E2E `scripts/e2e-smoke.mjs`), Cordis 4.3 + compatibilidad avanzada `4.0.0-rc.17`, Node.js `^24.22.3 || >=26.13.1`, Windows / macOS / Linux.

<!-- automd:compatible-skills -->
### Skills externos verificados (278/311 repositorios, 89.4%)

Verificación automatizada en sandbox sobre **311 repositorios externos deduplicados**: **278 repositorios compatibles (89.4%; 89.4% excluyendo timeouts)** y **18,354+ skills admitidos** sin brechas de importación o ejecución.

- Repositorios destacados: `github:mattpocock/skills` (39) · `github:obra/superpowers` (15) · `github:multica-ai/andrej-karpathy-skills` (2) · `github:DietrichGebert/ponytail` (15) · `github:anthropics/skills` (18) · `github:nextlevelbuilder/ui-ux-pro-max-skill` (13)
- Catálogo completo con comandos `/graft add`: [docs/COMPATIBLE_SKILLS.md](docs/COMPATIBLE_SKILLS.md)
<!-- /automd:compatible-skills -->

## Desarrollo y licencia

```sh
npm test
```

Licenciado bajo **Apache-2.0** (ver [LICENSE](LICENSE)).
