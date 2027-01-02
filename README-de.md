<div align="center">

# dsh-skill-graft

**Native Runtime zum sicheren Einbinden externer Agent Skills in DeepSeek Harness**

`v0.5.2` · `DSH ^0.4.1-alpha.1` · `Node ^24.22.3 || >=26.13.1` · `Zero Runtime Deps` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · **Deutsch** · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> Kompatibilität: DSH `^0.4.1-alpha.1` (abgestimmt auf PTC-`run_code`-Standardmodus & Cordis 4.3) · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · Cordis ID `perrylink-skill-graft` · Verifiziert auf `dsh-v0.4.1-alpha.1` (2026-12-30)
<!-- /automd:compat -->

## Problem und Positionierung

Das ungeprüfte Einbinden externer `SKILL.md`, `skills.sh`, ClawHub-, Claude-Code-Plugins oder Cursor-`.mdc`-Regeln birgt Risiken durch Supply-Chain-Angriffe, Kontext-Kürzung, Namenskollisionen und unkontrollierte Skriptausführung. `dsh-skill-graft` (Cordis ID `perrylink-skill-graft`) ist eine **abhängigkeitsfreie Host-Runtime** für DSH `0.4.x` mit **statischem Sicherheits-Audit, PTC-Anpassung, Anti-Truncation-Chunking, monotonen Session-Guards und nativer Bundle-Graduierung**.

- **Keine Projektverschmutzung & Kaltstart-Hydration**: Lockfiles liegen unter `~/.dsh/skill-graft/dsh-skills-lock.json` (`0o600`), Snapshots unter `~/.dsh/skill-graft/store/<sha256>/` (`0o700`) und werden beim Neustart automatisch wiederhergestellt.
- **Layer-1-Supply-Chain-Gate & TOCTOU-Prüfung**: Regeln `SEC-001`–`SEC-011` blockieren Path Traversal, Symlink-Ausbrüche, versteckte Zeichen und gepipte Shell-Downloads; Skripte erfordern SHA-256-Freigabe, erneute Hash-Prüfung vor Start (`TOCTOU_HASH_MISMATCH`) sowie Bereinigung von `DSH_*`-Umgebungsvariablen.
- **Überschreibt niemals integrierte Skills**: `GraftSkillProvider` (Rank `250`) weicht eingebauten Skills und benennt Konflikte in `graft-<source>-<name>` um.

## Architektur und Datenfluss

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-skill-graft-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-skill-graft-flow-v5-light.svg">
  <img alt="dsh-skill-graft Architekturfluss" src="docs/assets/dsh-skill-graft-flow-v5-light.svg" width="100%">
</picture>

1. **Audit & Aufnahme (`Audit & Admit`)**: `/graft add <spec>` prüft `local:`, `github:`, `skills.sh:`, `/.well-known/skills/`, `clawhub:` und `.mdc` per Layer-1-Scan und speichert sie im v2-SHA-256-Store samt atomarem Lockfile.
2. **Normalisierung & Routing (`Normalize & Route`)**: Teilt Texte über `6,000` Zeichen automatisch auf, passt PTC `run_code` an und platziert `.mdc`-Regeln in doppelten KV-Cache-Slots (`order: 130` / `260`) plus `<active_grafted_skills>`-Anker (`order: 265`).
3. **Geschützte Ausführung (`Guard & Run`)**: Aktiviert sitzungsbezogenes `ctx.tools.guard()` für `disallowed-tools`; führt `graft_run_script` mit SHA-256-Freigabe + TOCTOU-Prüfung + Minimal-Env aus; isoliert `context: fork` im Nur-Lese-Subagenten `graft_run_forked`.
4. **Telemetrie & Native Graduierung**: Speichert 7-Tage-Nutzung in `telemetry.json` und kompiliert häufig genutzte Skills per `/graft graduate <name> <outDir>` als natives `dsh.bundle`.

<!-- automd:compatible-skills -->
> Automatisches Sandbox-Audit & E2E-Retrieval über **311 externe Repositories**: **278 kompatibel (89.4%)**, **18,354+ einzelne Skills** sicher aufgenommen. Vollständiger Katalog: [docs/COMPATIBLE_SKILLS.md](docs/COMPATIBLE_SKILLS.md).
<!-- /automd:compatible-skills -->

## Schnellstart

### 1. Plugin installieren

```bash
dsh plugin --profile web add dsh-skill-graft
```

### 2. Einbindung prüfen

```powershell
dsh --profile web --dump-config | Select-String -Pattern 'id: perrylink-skill-graft' -Context 0,3
```

### 3. Erster Befehl

In der Sitzung testen:
> Führe `/graft add local:<dein-skill-verzeichnis>` aus, um eine lokale `SKILL.md` / `.mdc` zu prüfen und zu importieren, inspiziere sie mit `/graft info <name>` oder suche per `graft_search`.

Deinstallieren: `dsh plugin --profile web remove dsh-skill-graft`.

## Funktionen und Sicherheitsgrenzen

| Einstiegstyp | Name | Sicherheitsmechanismus & Zweck |
| :--- | :--- | :--- |
| Slash-Befehl | `/graft add \| list \| info \| update` | Multi-Source-Erkennung & sicheres Entpacken (entfernt Claude-`hooks`/`bin`; setzt ClawHub-`install` in Quarantäne) |
| Slash-Befehl | `/graft audit \| trust \| deactivate \| remove \| gc \| graduate` | Layer-1-Audit, Trust-Tier-Wechsel, `tools.guard`-Freigabe, Snapshot-GC und native `dsh.bundle`-Graduierung |
| Agent-Tool | `graft_search` / `graft_read_section` / `graft_inspect` | Abhängigkeitsfreie BM25-Suche (ohne Quarantäne), Traversal-sicheres Abschnittslesen mit `recoveryHint`, lokales Audit |
| Agent-Tool | `graft_run_script` / `graft_run_forked` | SHA-256-Freigabe + TOCTOU-Prüfung + `DSH_*`-Bereinigung; Nur-Lese-Subagent für `context: fork` |

Vollständige Architektur und Bedrohungsmodell: [ARCHITECTURE.md](ARCHITECTURE.md) und [SECURITY.md](SECURITY.md).

## Konfiguration

| Schlüssel | Standard | Beschreibung |
| :--- | :--- | :--- |
| `dshHome` | `$DSH_HOME` oder `~/.dsh` | Stammverzeichnis für den Content-Addressed Store und das Standard-Lockfile |
| `lockfilePath` | `<dshHome>/skill-graft/dsh-skills-lock.json` | Benutzerdefinierter Lockfile-Pfad; `null` oder `false` deaktiviert Festplattenpersistenz |
| `telemetryPath` | `<dirname(lockfilePath)>/telemetry.json` | Pfad der 7-Tage-Telemetrie; `null` oder `false` für reinen Speicherbetrieb |
| `storeRoot` | `<dshHome>/skill-graft/store` | Verzeichnis für Content-Addressed Snapshots (`0o700`) |
| `autoHydrate` | `true` | Beim Start Skills und Vertrauensstufen automatisch aus dem Lockfile wiederherstellen |
| `projectionStateSchema` | `undefined` | Optionales Zod-Schema für einen persistenten Reducer unter `ctx.sessionProjections` |
| `volatileConfig.defaultTimeoutMs` | `30000` | Standard-Timeout (ms) für Remote-Abrufe und Skript-Freigaben |
| `volatileConfig.catalogBudgetChars` | `8000` | Zeichenbudget für den Skill-Katalogindex |
| `volatileConfig.graduationCallThreshold7d` | `20` | 7-Tage-Aufrufschwelle für native Graduierungsempfehlung |
| `volatileConfig.graduationScriptThreshold7d` | `10` | 7-Tage-Skriptausführungsschwelle für native Graduierungsempfehlung |

Vollständige Typdefinitionen in [types.d.ts](types.d.ts).

## Entwicklung und Lizenz

```bash
# Alle Unit-Tests und 11-Sprachen-README-Sync ausführen
npm run check

# E2E-Smoke-Test ausführen
npm run test:e2e
```

- **Voraussetzungen**: Node `^24.22.3 || >=26.13.1`, DSH `^0.4.1-alpha.1`
- **Deklarierte Fähigkeiten**: `fs:read`, `fs:write`, `subprocess`, `network:egress`, `credentials:read`, `system-prompt:write`, `tools:register`
- **Lizenz**: [Apache-2.0](LICENSE)
