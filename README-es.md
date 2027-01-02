<div align="center">

# dsh-skill-graft

**Entorno nativo para injertar de forma segura Agent Skills externos en DeepSeek Harness**

`v0.5.2` · `DSH ^0.4.1-alpha.1` · `Node ^24.22.3 || >=26.13.1` · `Zero Runtime Deps` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · **Español** · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> Compatibilidad: DSH `^0.4.1-alpha.1` (alineado con modo PTC `run_code` y Cordis 4.3) · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · Cordis ID `perrylink-skill-graft` · Verificado en `dsh-v0.4.1-alpha.1` (2026-12-30)
<!-- /automd:compat -->

## Problema y propósito

Inyectar directamente `SKILL.md`, `skills.sh`, ClawHub, plugins de Claude Code o reglas `.mdc` de Cursor en el prompt del agente introduce riesgos de cadena de suministro, truncamiento de contexto, colisiones de nombres y ejecución sin control de scripts. `dsh-skill-graft` (Cordis ID `perrylink-skill-graft`) es un **plugin host sin dependencias externas** para DSH `0.4.x` que gestiona **auditoría estática, adaptación PTC, fragmentación anti-truncamiento, guardias monótonas de sesión y graduación a bundle nativo**.

- **Cero contaminación del proyecto y recuperación en frío**: Guarda lockfiles en `~/.dsh/skill-graft/dsh-skills-lock.json` (`0o600`) y snapshots en `~/.dsh/skill-graft/store/<sha256>/` (`0o700`), restaurando habilidades, niveles de confianza y aprobaciones al reiniciar.
- **Compuerta Layer 1 y revalidación TOCTOU**: Las reglas `SEC-001`–`SEC-011` bloquean path traversal, escapes de symlinks, caracteres ocultos y descargas entubadas a shell; los scripts exigen aprobación SHA-256, revalidan el hash justo antes de ejecutarse (`TOCTOU_HASH_MISMATCH`) y eliminan variables sensibles `DSH_*`.
- **Nunca sobrescribe habilidades integradas**: `GraftSkillProvider` (rank `250`) cede ante las integradas y renombra colisiones como `graft-<source>-<name>`.

## Arquitectura y flujo de datos

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-skill-graft-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-skill-graft-flow-v5-light.svg">
  <img alt="Flujo de arquitectura de dsh-skill-graft" src="docs/assets/dsh-skill-graft-flow-v5-light.svg" width="100%">
</picture>

1. **Auditoría y admisión (`Audit & Admit`)**: `/graft add <spec>` procesa `local:`, `github:`, `skills.sh:`, `/.well-known/skills/`, `clawhub:` y `.mdc` mediante análisis estático Layer 1 hacia el almacén v2 SHA-256 y lockfile atómico.
2. **Normalización y enrutamiento (`Normalize & Route`)**: Divide cuerpos mayores de `6,000` caracteres, adapta el modo PTC `run_code` y ubica reglas `.mdc` en ranuras KV-Cache duales (`order: 130` / `260`) más el ancla `<active_grafted_skills>` (`order: 265`).
3. **Ejecución controlada (`Guard & Run`)**: Activa `ctx.tools.guard()` por sesión para `disallowed-tools`; ejecuta `graft_run_script` con aprobación SHA-256 + revalidación TOCTOU + entorno mínimo; aísla `context: fork` en subagentes de solo lectura `graft_run_forked`.
4. **Telemetría y graduación nativa**: Guarda 7 días de uso en `telemetry.json` y compila habilidades frecuentes en plugins `dsh.bundle` nativos con `/graft graduate <name> <outDir>`.

<!-- automd:compatible-skills -->
> Auditoría automatizada y verificación E2E en sandbox sobre **311 repositorios externos**: **278 compatibles (89.4%)**, con **18,354+ skills individuales** admitidos con seguridad. Catálogo completo en [docs/COMPATIBLE_SKILLS.md](docs/COMPATIBLE_SKILLS.md).
<!-- /automd:compatible-skills -->

## Inicio rápido

### 1. Instalar el plugin

```bash
dsh plugin --profile web add dsh-skill-graft
```

### 2. Verificar instalación

```powershell
dsh --profile web --dump-config | Select-String -Pattern 'id: perrylink-skill-graft' -Context 0,3
```

### 3. Primer comando de prueba

Prueba en tu sesión:
> Ejecuta `/graft add local:<tu-directorio-skill>` para auditar e importar un `SKILL.md` / `.mdc` local, revisa el detalle con `/graft info <name>` o busca con `graft_search`.

Desinstalar: `dsh plugin --profile web remove dsh-skill-graft`.

## Capacidades y límites de seguridad

| Tipo de entrada | Nombre | Mecanismo de seguridad y propósito |
| :--- | :--- | :--- |
| Comando slash | `/graft add \| list \| info \| update` | Descubrimiento multiorigen y desempaquetado seguro (elimina `hooks`/`bin` de Claude; aísla directivas `install` de ClawHub) |
| Comando slash | `/graft audit \| trust \| deactivate \| remove \| gc \| graduate` | Auditoría Layer 1, ajuste de confianza, liberación de `tools.guard`, limpieza GC de snapshots y graduación `dsh.bundle` |
| Herramienta agente | `graft_search` / `graft_read_section` / `graft_inspect` | Búsqueda BM25 sin dependencias (excluye cuarentena), lectura segura contra path traversal con `recoveryHint`, auditoría local |
| Herramienta agente | `graft_run_script` / `graft_run_forked` | Aprobación SHA-256 + revalidación TOCTOU previa + limpieza `DSH_*`; subagente de solo lectura para `context: fork` |

Arquitectura completa y modelo de amenazas: [ARCHITECTURE.md](ARCHITECTURE.md) y [SECURITY.md](SECURITY.md).

## Configuración

| Clave | Predeterminado | Descripción |
| :--- | :--- | :--- |
| `dshHome` | `$DSH_HOME` o `~/.dsh` | Directorio raíz para el almacén por contenido y el lockfile predeterminado |
| `lockfilePath` | `<dshHome>/skill-graft/dsh-skills-lock.json` | Ruta personalizada del lockfile; usa `null` o `false` para desactivar persistencia en disco |
| `telemetryPath` | `<dirname(lockfilePath)>/telemetry.json` | Ruta de telemetría de 7 días; usa `null` o `false` para modo solo en memoria |
| `storeRoot` | `<dshHome>/skill-graft/store` | Directorio de snapshots direccionados por contenido (`0o700`) |
| `autoHydrate` | `true` | Restaurar automáticamente habilidades y niveles de confianza desde el lockfile al iniciar |
| `projectionStateSchema` | `undefined` | Esquema Zod opcional para registrar un reductor persistente en `ctx.sessionProjections` |
| `volatileConfig.defaultTimeoutMs` | `30000` | Tiempo límite predeterminado (ms) para descargas remotas y aprobaciones de scripts |
| `volatileConfig.catalogBudgetChars` | `8000` | Presupuesto de caracteres para el índice del catálogo de habilidades |
| `volatileConfig.graduationCallThreshold7d` | `20` | Umbral de invocaciones en 7 días para sugerir graduación nativa |
| `volatileConfig.graduationScriptThreshold7d` | `10` | Umbral de ejecuciones de scripts en 7 días para sugerir graduación nativa |

Definiciones completas de tipos en [types.d.ts](types.d.ts).

## Desarrollo y licencia

```bash
# Ejecutar todas las pruebas unitarias y sincronización de los 11 README
npm run check

# Ejecutar prueba de humo E2E
npm run test:e2e
```

- **Requisitos**: Node `^24.22.3 || >=26.13.1`, DSH `^0.4.1-alpha.1`
- **Capacidades declaradas**: `fs:read`, `fs:write`, `subprocess`, `network:egress`, `credentials:read`, `system-prompt:write`, `tools:register`
- **Licencia**: [Apache-2.0](LICENSE)
