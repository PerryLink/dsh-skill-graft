<div align="center">

# dsh-skill-graft

**Нативный рантейм для безопасного подключения внешних Agent Skills в DeepSeek Harness**

`v0.5.1` · `DSH ^0.4.1-alpha.1` · `Node ^24.22.3 || >=26.13.1` · `Zero Runtime Deps` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · **Русский**

</div>

<!-- automd:compat -->
> Совместимость: DSH `^0.4.1-alpha.1` (режим PTC `run_code` и Cordis 4.3) · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · Cordis ID `perrylink-skill-graft` · Проверено на `dsh-v0.4.1-alpha.1` (2026-12-30)
<!-- /automd:compat -->

## Проблема и назначение

Прямая вставка внешних `SKILL.md`, `skills.sh`, ClawHub, плагинов Claude Code или правил Cursor `.mdc` в промпт создаёт риски атак на цепочку поставок, обрезки контекста, конфликта имён и неконтролируемого запуска скриптов. `dsh-skill-graft` (Cordis ID `perrylink-skill-graft`) — **хостовый плагин без внешних зависимостей** для DSH `0.4.x`, обеспечивающий **статический аудит, адаптацию под PTC, разбиение длинных текстов, монотонные сессионные ограничения и выпуск нативных бандлов**.

- **Чистый репозиторий и авто-восстановление**: Lockfile хранится в `~/.dsh/skill-graft/dsh-skills-lock.json` (`0o600`), снимки — в `~/.dsh/skill-graft/store/<sha256>/` (`0o700`), с автоматическим восстановлением после перезапуска.
- **Шлюз Layer 1 и проверка TOCTOU**: Правила `SEC-001`–`SEC-011` блокируют path traversal, выход по симлинкам, скрытые символы и конвейерную загрузку скриптов; запуск скриптов требует одобрения по SHA-256, повторной проверки хэша перед стартом (`TOCTOU_HASH_MISMATCH`) и очистки переменных `DSH_*`.
- **Без перезаписи встроенных навыков**: `GraftSkillProvider` (rank `250`) уступает встроенным навыкам и при совпадении переименовывает в `graft-<source>-<name>`.

## Архитектура и поток данных

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-skill-graft-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-skill-graft-flow-v5-light.svg">
  <img alt="Архитектура dsh-skill-graft" src="docs/assets/dsh-skill-graft-flow-v5-light.svg" width="100%">
</picture>

1. **Аудит и приём (`Audit & Admit`)**: `/graft add <spec>` принимает `local:`, `github:`, `skills.sh:`, `/.well-known/skills/`, `clawhub:` и `.mdc` через статическую проверку Layer 1 в хранилище v2 SHA-256 и атомарный lockfile.
2. **Нормализация и маршрутизация (`Normalize & Route`)**: Делит тексты свыше `6,000` символов, адаптирует PTC `run_code` и размещает `.mdc` в двух слотах KV-Cache (`order: 130` / `260`) плюс якорь `<active_grafted_skills>` (`order: 265`).
3. **Защищённое выполнение (`Guard & Run`)**: Включает сессионный `ctx.tools.guard()` для `disallowed-tools`; запускает `graft_run_script` с одобрением SHA-256 + проверкой TOCTOU + минимальным окружением; изолирует `context: fork` в субагенте чтения `graft_run_forked`.
4. **Телеметрия и выпуск бандла**: Хранит 7-дневную статистику в `telemetry.json` и компилирует частые навыки в нативные плагины `dsh.bundle` командой `/graft graduate <name> <outDir>`.

<!-- automd:compatible-skills -->
> Автоматический аудит и E2E-проверка в песочнице по **311 внешним репозиториям**: **278 совместимы (89.4%)**, безопасно принято **18,354+ отдельных навыков**. Полный каталог: [docs/COMPATIBLE_SKILLS.md](docs/COMPATIBLE_SKILLS.md).
<!-- /automd:compatible-skills -->

## Быстрый старт

### 1. Установите плагин

```bash
dsh plugin --profile web add dsh-skill-graft
```

### 2. Проверьте подключение

```powershell
dsh --profile web --dump-config | Select-String -Pattern 'id: perrylink-skill-graft' -Context 0,3
```

### 3. Первый тест

Попробуйте в сессии:
> Выполните `/graft add local:<каталог-навыка>` для аудита и импорта локального `SKILL.md` / `.mdc`, затем проверьте `/graft info <name>` или выполните поиск через `graft_search`.

Удаление: `dsh plugin --profile web remove dsh-skill-graft`.

## Возможности и границы безопасности

| Тип входа | Название | Механизм безопасности и назначение |
| :--- | :--- | :--- |
| Slash-команда | `/graft add \| list \| info \| update` | Поиск из разных источников и безопасная распаковка (удаление `hooks`/`bin` из Claude; карантин `install` из ClawHub) |
| Slash-команда | `/graft audit \| trust \| deactivate \| remove \| gc \| graduate` | Аудит Layer 1, смена уровня доверия, снятие `tools.guard`, сборка мусора GC и выпуск `dsh.bundle` |
| Инструмент агента | `graft_search` / `graft_read_section` / `graft_inspect` | BM25-поиск без зависимостей (исключая карантин), безопасное чтение секций с `recoveryHint`, локальный аудит |
| Инструмент агента | `graft_run_script` / `graft_run_forked` | Одобрение SHA-256 + проверка TOCTOU + очистка `DSH_*`; изолированный субагент чтения для `context: fork` |

Полная архитектура и модель угроз: [ARCHITECTURE.md](ARCHITECTURE.md) и [SECURITY.md](SECURITY.md).

## Конфигурация

| Ключ | По умолчанию | Описание |
| :--- | :--- | :--- |
| `dshHome` | `$DSH_HOME` или `~/.dsh` | Корневой каталог хранилища по содержимому и lockfile по умолчанию |
| `lockfilePath` | `<dshHome>/skill-graft/dsh-skills-lock.json` | Пользовательский путь к lockfile; `null` или `false` отключает запись на диск |
| `telemetryPath` | `<dirname(lockfilePath)>/telemetry.json` | Путь к 7-дневной телеметрии; `null` или `false` — только в памяти |
| `storeRoot` | `<dshHome>/skill-graft/store` | Каталог снимков с адресацией по содержимому (`0o700`) |
| `autoHydrate` | `true` | Автоматически восстанавливать навыки и уровни доверия из lockfile при старте |
| `projectionStateSchema` | `undefined` | Опциональная схема Zod для регистрации редьюсера в `ctx.sessionProjections` |
| `volatileConfig.defaultTimeoutMs` | `30000` | Таймаут по умолчанию (мс) для удалённых загрузок и одобрения скриптов |
| `volatileConfig.catalogBudgetChars` | `8000` | Лимит символов для индекса каталога навыков |
| `volatileConfig.graduationCallThreshold7d` | `20` | Порог вызовов за 7 дней для рекомендации нативного выпуска |
| `volatileConfig.graduationScriptThreshold7d` | `10` | Порог запусков скриптов за 7 дней для рекомендации нативного выпуска |

Полные типы см. в [types.d.ts](types.d.ts).

## Разработка и лицензия

```bash
# Запустить все модульные тесты и проверку синхронизации 11 README
npm run check

# Запустить E2E smoke-тест
npm run test:e2e
```

- **Требования**: Node `^24.22.3 || >=26.13.1`, DSH `^0.4.1-alpha.1`
- **Заявленные права**: `fs:read`, `fs:write`, `subprocess`, `network:egress`, `credentials:read`, `system-prompt:write`, `tools:register`
- **Лицензия**: [Apache-2.0](LICENSE)
