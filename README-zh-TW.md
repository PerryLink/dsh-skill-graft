<div align="center">

# dsh-skill-graft

**將外部 Agent Skill 生態安全嫁接至 DeepSeek Harness 的原生執行期**

`v0.5.1` · `DSH ^0.4.1-alpha.1` · `Node ^24.22.3 || >=26.13.1` · `Zero Runtime Deps` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · **繁體中文** · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> 相容性：DSH `^0.4.1-alpha.1`（已對齊預設 PTC `run_code` 模式與 Cordis 4.3）· Node `^24.22.3 || >=26.13.1` · Apache-2.0 · Cordis ID `perrylink-skill-graft` · 最近核驗 `dsh-v0.4.1-alpha.1`（2026-12-30）· 社群外掛，與 DeepSeek 官方無關
<!-- /automd:compat -->

## 痛點與定位

直接把外部 `SKILL.md`、`skills.sh`、ClawHub、Claude Code 外掛或 Cursor `.mdc` 塞進 Agent 提示詞，容易引發供應鏈投毒、上下文截斷、同名技能衝突與不受控腳本執行。`dsh-skill-graft`（Cordis ID `perrylink-skill-graft`）是面向 DSH `0.4.x` 的**零第三方執行期相依純主機端外掛**，負責外部 Skill 的**靜態安全稽核入庫、PTC 適配、超長防截斷分片、工作階段級單調硬護欄與高頻原生畢業**。

- **零專案污染與冷重啟自癒**：預設鎖檔寫入 `~/.dsh/skill-graft/dsh-skills-lock.json`（`0o600`），內容尋址快照存入 `~/.dsh/skill-graft/store/<sha256>/`（`0o700`），冷重啟後自動恢復所有技能、信任等級與腳本審批雜湊。
- **Layer 1 供應鏈閘門與 TOCTOU 複核**：入庫前執行 `SEC-001`–`SEC-011` 硬攔截路徑穿越、符號連結越界、隱藏字元與管線下載執行；腳本首次執行彈出 SHA-256 審批卡片，並在執行前二次複核檔案雜湊（防 TOCTOU 竄改），同時清除 `DSH_*` 等宿主敏感環境變數。
- **不覆蓋內建技能**：`GraftSkillProvider`（rank `250`）低於宿主內建技能，同名自動消歧為 `graft-<source>-<name>`。

## 架構與資料流

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-skill-graft-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-skill-graft-flow-v5-light.svg">
  <img alt="dsh-skill-graft 架構流程" src="docs/assets/dsh-skill-graft-flow-v5-light.svg" width="100%">
</picture>

1. **稽核與入庫（Audit & Admit）**：`/graft add <spec>` 支援 `local:`、`github:`、`skills.sh:`、`/.well-known/skills/`、`clawhub:` 與 Cursor `.mdc`，經 Layer 1 靜態掃描後以 v2 SHA-256 寫入內容尋址倉庫與原子鎖檔。
2. **正規化與分片路由（Normalize & Route）**：內文超過 `6,000` 字元自動按標題或 3,500 字元視窗分片；自動適配 PTC `run_code` 模式；`.mdc` 規則拆分為雙層 KV-Cache 槽位（`order: 130` / `260`）與 `order: 265` `<active_grafted_skills>` 抗壓縮錨點。
3. **受控執行（Guard & Run）**：啟用含 `disallowed-tools` 的技能時自動掛載工作階段級 `ctx.tools.guard()`；`graft_run_script` 執行 SHA-256 審批 + TOCTOU 二次校驗 + 最小環境變數白名單；`context: fork` 技能交由唯讀隔離的 `graft_run_forked` 子代理執行。
4. **遙測與原生畢業（Telemetry & Graduate）**：7 天呼叫與腳本遙測持久化至 `telemetry.json`，達標後透過 `/graft graduate <name> <outDir>` 編譯為可直接執行的原生 `dsh.bundle`。

<!-- automd:compatible-skills -->
> 已在獨立沙箱中完成 **311 個去重外部倉庫** 自動化稽核與端對端檢索驗證：**278 個倉庫相容通過（89.4%）**，累計安全入庫 **18,354+ 個單體 Skill**。完整清單見 [docs/COMPATIBLE_SKILLS.md](docs/COMPATIBLE_SKILLS.md)。
<!-- /automd:compatible-skills -->

## 3 分鐘上手

### 1. 安裝外掛

```bash
dsh plugin --profile web add dsh-skill-graft
```

### 2. 驗證掛載

```powershell
dsh --profile web --dump-config | Select-String -Pattern 'id: perrylink-skill-graft' -Context 0,3
```

### 3. 裝完後第一句試試

在工作階段中直接輸入：
> 執行 `/graft add local:<你的技能目錄>` 稽核並匯入本機 `SKILL.md` / `.mdc`，隨後執行 `/graft info <name>` 查看稽核、分片與遙測詳情，或讓模型呼叫 `graft_search` 檢索已嫁接技能。

移除指令：`dsh plugin --profile web remove dsh-skill-graft`。

## 核心能力與安全邊界

| 入口類型 | 名稱 | 安全機制與用途 |
| :--- | :--- | :--- |
| 斜線指令 | `/graft add \| list \| info \| update` | 多源發現與安全拆包（Claude Code 剔除 `hooks`/`bin`，ClawHub 剝離 `install` 並入 `quarantined`） |
| 斜線指令 | `/graft audit \| trust \| deactivate \| remove \| gc \| graduate` | Layer 1 稽核、信任等級熱切換、釋放 `tools.guard`、孤兒快照清理與原生 `dsh.bundle` 畢業 |
| 代理工具 | `graft_search` / `graft_read_section` / `graft_inspect` | 零相依中英文 BM25 檢索（排除隔離區）、防路徑穿越讀取分片/參考文件（帶 `recoveryHint`）、本機稽核 |
| 代理工具 | `graft_run_script` / `graft_run_forked` | SHA-256 審批 + 執行前 TOCTOU 二次校驗 + `DSH_*` 環境變數清除；`context: fork` 唯讀子代理隔離 |

完整架構與安全威脅模型見 [ARCHITECTURE.md](ARCHITECTURE.md) 與 [SECURITY.md](SECURITY.md)。

## 設定

| 鍵 | 預設值 | 說明 |
| :--- | :--- | :--- |
| `dshHome` | `$DSH_HOME` 或 `~/.dsh` | 內容尋址倉庫與預設鎖檔的根目錄 |
| `lockfilePath` | `<dshHome>/skill-graft/dsh-skills-lock.json` | 自訂鎖檔路徑；設為 `null` 或 `false` 時停用磁碟持久化 |
| `telemetryPath` | `<dirname(lockfilePath)>/telemetry.json` | 7 天遙測持久化路徑；設為 `null` 或 `false` 時僅保留記憶體態 |
| `storeRoot` | `<dshHome>/skill-graft/store` | 內容尋址倉庫目錄（自動建立為 `0o700`） |
| `autoHydrate` | `true` | 啟動時自動從鎖檔恢復已嫁接技能與信任等級 |
| `projectionStateSchema` | `undefined` | 選用 Zod schema；傳入時向宿主 `ctx.sessionProjections` 註冊持久化摺疊器 |
| `volatileConfig.defaultTimeoutMs` | `30000` | 遠端拉取與腳本審批預設逾時（毫秒） |
| `volatileConfig.catalogBudgetChars` | `8000` | 技能目錄索引字元預算 |
| `volatileConfig.graduationCallThreshold7d` | `20` | 7 天呼叫次數達到該門檻時提示原生畢業 |
| `volatileConfig.graduationScriptThreshold7d` | `10` | 7 天腳本執行次數達到該門檻時提示原生畢業 |

完整類型定義見 [types.d.ts](types.d.ts)。

## 開發與授權

```bash
# 執行全部單元測試與 11 語 README 同步校驗
npm run check

# 單獨執行端對端冒煙測試
npm run test:e2e
```

- **執行環境**：Node `^24.22.3 || >=26.13.1`，DSH `^0.4.1-alpha.1`
- **聲明權限**：`fs:read`、`fs:write`、`subprocess`、`network:egress`、`credentials:read`、`system-prompt:write`、`tools:register`
- **開源授權**：[Apache-2.0](LICENSE)
