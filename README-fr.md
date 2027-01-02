<div align="center">

# dsh-skill-graft

**Runtime natif pour greffer en toute sécurité des Agent Skills externes dans DeepSeek Harness**

`v0.5.1` · `DSH ^0.4.1-alpha.1` · `Node ^24.22.3 || >=26.13.1` · `Zero Runtime Deps` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · **Français** · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> Compatibilité : DSH `^0.4.1-alpha.1` (aligné sur le mode PTC `run_code` et Cordis 4.3) · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · Cordis ID `perrylink-skill-graft` · Vérifié sur `dsh-v0.4.1-alpha.1` (2026-12-30)
<!-- /automd:compat -->

## Problème et positionnement

Injecter directement des `SKILL.md`, `skills.sh`, ClawHub, plugins Claude Code ou règles `.mdc` Cursor dans le prompt expose à des risques de chaîne logistique, troncature de contexte, collisions de noms et exécution non contrôlée de scripts. `dsh-skill-graft` (Cordis ID `perrylink-skill-graft`) est un **plugin hôte sans dépendance externe** pour DSH `0.4.x` assurant **audit statique, adaptation PTC, découpage anti-troncature, garde-fous monotones de session et graduation en bundle natif**.

- **Zéro pollution de dépôt & réhydratation à froid** : Stocke les lockfiles dans `~/.dsh/skill-graft/dsh-skills-lock.json` (`0o600`) et les instantanés dans `~/.dsh/skill-graft/store/<sha256>/` (`0o700`), restaurant tout automatiquement au redémarrage.
- **Portail Layer 1 & revérification TOCTOU** : Les règles `SEC-001`–`SEC-011` bloquent path traversal, évasion de liens symboliques, caractères cachés et téléchargements pipés ; les scripts exigent une approbation SHA-256, une revérification du hash juste avant lancement (`TOCTOU_HASH_MISMATCH`) et le nettoyage des variables `DSH_*`.
- **Ne masque jamais les skills intégrés** : `GraftSkillProvider` (rank `250`) cède la priorité aux skills natifs et renomme les collisions en `graft-<source>-<name>`.

## Architecture et flux de données

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-skill-graft-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-skill-graft-flow-v5-light.svg">
  <img alt="Flux d'architecture de dsh-skill-graft" src="docs/assets/dsh-skill-graft-flow-v5-light.svg" width="100%">
</picture>

1. **Audit et admission (`Audit & Admit`)** : `/graft add <spec>` ingère `local:`, `github:`, `skills.sh:`, `/.well-known/skills/`, `clawhub:` et `.mdc` via analyse statique Layer 1 vers le magasin v2 SHA-256 et le lockfile atomique.
2. **Normalisation et routage (`Normalize & Route`)** : Découpe les textes dépassant `6,000` caractères, adapte le mode PTC `run_code` et place les règles `.mdc` dans deux emplacements KV-Cache (`order: 130` / `260`) plus l'ancre `<active_grafted_skills>` (`order: 265`).
3. **Exécution encadrée (`Guard & Run`)** : Active `ctx.tools.guard()` par session pour `disallowed-tools` ; exécute `graft_run_script` derrière approbation SHA-256 + revérification TOCTOU + environnement minimal ; isole `context: fork` dans un sous-agent lecture seule `graft_run_forked`.
4. **Télémétrie et graduation native** : Conserve 7 jours d'usage dans `telemetry.json` et compile les skills fréquents en plugins `dsh.bundle` natifs via `/graft graduate <name> <outDir>`.

<!-- automd:compatible-skills -->
> Audit automatisé et vérification E2E en sandbox sur **311 dépôts externes** : **278 compatibles (89.4%)**, soit **18,354+ skills individuels** admis en sécurité. Catalogue complet : [docs/COMPATIBLE_SKILLS.md](docs/COMPATIBLE_SKILLS.md).
<!-- /automd:compatible-skills -->

## Démarrage rapide

### 1. Installer le plugin

```bash
dsh plugin --profile web add dsh-skill-graft
```

### 2. Vérifier le montage

```powershell
dsh --profile web --dump-config | Select-String -Pattern 'id: perrylink-skill-graft' -Context 0,3
```

### 3. Premier essai

Essayez dans votre session :
> Lancez `/graft add local:<votre-dossier-skill>` pour auditer et importer un `SKILL.md` / `.mdc` local, inspectez-le avec `/graft info <name>` ou recherchez avec `graft_search`.

Désinstaller : `dsh plugin --profile web remove dsh-skill-graft`.

## Capacités et limites de sécurité

| Type d'entrée | Nom | Mécanisme de sécurité et rôle |
| :--- | :--- | :--- |
| Commande slash | `/graft add \| list \| info \| update` | Découverte multi-sources et extraction sûre (retire `hooks`/`bin` de Claude ; met en quarantaine `install` de ClawHub) |
| Commande slash | `/graft audit \| trust \| deactivate \| remove \| gc \| graduate` | Audit Layer 1, niveau de confiance à chaud, libération de `tools.guard`, nettoyage GC et graduation `dsh.bundle` |
| Outil agent | `graft_search` / `graft_read_section` / `graft_inspect` | Recherche BM25 sans dépendance (hors quarantaine), lecture protégée contre path traversal avec `recoveryHint`, audit local |
| Outil agent | `graft_run_script` / `graft_run_forked` | Approbation SHA-256 + revérification TOCTOU + purge `DSH_*` ; sous-agent lecture seule pour `context: fork` |

Architecture complète et modèle de menace : [ARCHITECTURE.md](ARCHITECTURE.md) et [SECURITY.md](SECURITY.md).

## Configuration

| Clé | Défaut | Description |
| :--- | :--- | :--- |
| `dshHome` | `$DSH_HOME` ou `~/.dsh` | Répertoire racine du magasin adressé par contenu et du lockfile par défaut |
| `lockfilePath` | `<dshHome>/skill-graft/dsh-skills-lock.json` | Chemin personnalisé du lockfile ; `null` ou `false` désactive la persistance disque |
| `telemetryPath` | `<dirname(lockfilePath)>/telemetry.json` | Chemin de télémétrie sur 7 jours ; `null` ou `false` pour mémoire uniquement |
| `storeRoot` | `<dshHome>/skill-graft/store` | Répertoire des instantanés adressés par contenu (`0o700`) |
| `autoHydrate` | `true` | Restaurer automatiquement skills et niveaux de confiance depuis le lockfile au démarrage |
| `projectionStateSchema` | `undefined` | Schéma Zod optionnel pour enregistrer un réducteur persistant sur `ctx.sessionProjections` |
| `volatileConfig.defaultTimeoutMs` | `30000` | Délai maximal par défaut (ms) pour téléchargements et approbations de scripts |
| `volatileConfig.catalogBudgetChars` | `8000` | Budget en caractères pour l'index du catalogue de skills |
| `volatileConfig.graduationCallThreshold7d` | `20` | Seuil d'appels sur 7 jours pour proposer une graduation native |
| `volatileConfig.graduationScriptThreshold7d` | `10` | Seuil d'exécutions de scripts sur 7 jours pour proposer une graduation native |

Définitions complètes des types dans [types.d.ts](types.d.ts).

## Développement et licence

```bash
# Lancer les tests unitaires et la synchronisation des 11 README
npm run check

# Lancer le test de fumée E2E
npm run test:e2e
```

- **Prérequis** : Node `^24.22.3 || >=26.13.1`, DSH `^0.4.1-alpha.1`
- **Capacités déclarées** : `fs:read`, `fs:write`, `subprocess`, `network:egress`, `credentials:read`, `system-prompt:write`, `tools:register`
- **Licence** : [Apache-2.0](LICENSE)
