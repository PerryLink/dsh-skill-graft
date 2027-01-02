<div align="center">

# dsh-skill-graft

**将外部 Agent Skill 生态安全嫁接到 DeepSeek Harness 的原生运行时**

`v0.5.2` · `DSH ^0.4.1-alpha.1` · `Node ^24.22.3 || >=26.13.1` · `Zero Runtime Deps` · `Apache-2.0`

**简体中文** · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> 兼容性：DSH `^0.4.1-alpha.1`（已对齐默认 PTC `run_code` 模式与 Cordis 4.3）· Node `^24.22.3 || >=26.13.1` · Apache-2.0 · Cordis ID `perrylink-skill-graft` · 最近核验 `dsh-v0.4.1-alpha.1`（2026-12-30）· 社区插件，与 DeepSeek 官方无关
<!-- /automd:compat -->

## 痛点与定位

直接把外部 `SKILL.md`、`skills.sh`、ClawHub、Claude Code 插件或 Cursor `.mdc` 塞进 Agent 提示词，容易带来供应链投毒、上下文截断、同名技能冲突与不可控脚本执行。`dsh-skill-graft`（Cordis ID `perrylink-skill-graft`）是面向 DSH `0.4.x` 的**零第三方运行时依赖纯主机端插件**，负责外部 Skill 的**静态安全审计入库、PTC 适配、超长防截断分片、会话级单调硬护栏与高频原生毕业**。

- **零项目污染与冷重启自愈**：默认锁文件写入 `~/.dsh/skill-graft/dsh-skills-lock.json`（`0o600`），内容寻址快照存入 `~/.dsh/skill-graft/store/<sha256>/`（`0o700`），冷重启后自动恢复所有技能、信任等级与脚本审批哈希。
- **Layer 1 供应链闸门与 TOCTOU 复核**：入库前运行 `SEC-001`–`SEC-011` 硬拦截路径穿越、符号链接越界、隐藏字符及管道下载执行；脚本首次运行弹出 SHA-256 审批卡片，并在执行前二次复核文件哈希（防 TOCTOU 篡改），同时擦除 `DSH_*` 等宿主敏感环境变量。
- **不覆盖内置技能**：`GraftSkillProvider`（rank `250`）低于宿主内置技能，同名自动消歧为 `graft-<source>-<name>`。

## 架构与数据流

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-skill-graft-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-skill-graft-flow-v5-light.svg">
  <img alt="dsh-skill-graft 架构流程" src="docs/assets/dsh-skill-graft-flow-v5-light.svg" width="100%">
</picture>

1. **审计与入库（Audit & Admit）**：`/graft add <spec>` 支持 `local:`、`github:`、`skills.sh:`、`/.well-known/skills/`、`clawhub:` 与 Cursor `.mdc`，经 Layer 1 静态扫描后以 v2 SHA-256 写入内容寻址仓库与原子锁文件。
2. **规范化与分片路由（Normalize & Route）**：正文超过 `6,000` 字符自动按标题或 3,500 字符窗口分片；自动适配 PTC `run_code` 模式；`.mdc` 规则拆分为双层 KV-Cache 槽位（`order: 130` / `260`）与 `order: 265` `<active_grafted_skills>` 抗压缩锚点。
3. **受控执行（Guard & Run）**：激活含 `disallowed-tools` 的技能时自动启用会话级 `ctx.tools.guard()`；`graft_run_script` 执行 SHA-256 审批 + TOCTOU 二次校验 + 最小环境变量白名单；`context: fork` 技能交由只读隔离的 `graft_run_forked` 子代理运行。
4. **遥测与原生毕业（Telemetry & Graduate）**：7 天调用与脚本遥测持久化至 `telemetry.json`，达到阈值后通过 `/graft graduate <name> <outDir>` 编译为可直接运行的原生 `dsh.bundle`。

<!-- automd:compatible-skills -->
> 已在独立沙盒中完成 **311 个去重外部仓库** 自动化审计与端到端检索验证：**278 个仓库兼容通过（89.4%）**，累计安全入库 **18,354+ 个单体 Skill**。完整清单见 [docs/COMPATIBLE_SKILLS.md](docs/COMPATIBLE_SKILLS.md)。
<!-- /automd:compatible-skills -->

## 3 分钟上手

### 1. 安装插件

```bash
dsh plugin --profile web add dsh-skill-graft
```

### 2. 验证挂载

```powershell
dsh --profile web --dump-config | Select-String -Pattern 'id: perrylink-skill-graft' -Context 0,3
```

### 3. 装完后第一句试试

在会话中直接输入：
> 运行 `/graft add local:<你的技能目录>` 审计并导入本地 `SKILL.md` / `.mdc`，随后运行 `/graft info <name>` 查看审计、分片与遥测详情，或让模型调用 `graft_search` 检索已嫁接技能。

卸载命令：`dsh plugin --profile web remove dsh-skill-graft`。

## 核心能力与安全边界

| 入口类型 | 名称 | 安全机制与用途 |
| :--- | :--- | :--- |
| 斜杠命令 | `/graft add \| list \| info \| update` | 多源发现与安全拆包（Claude Code 剔除 `hooks`/`bin`，ClawHub 剥离 `install` 并入 `quarantined`） |
| 斜杠命令 | `/graft audit \| trust \| deactivate \| remove \| gc \| graduate` | Layer 1 审计、信任等级热切换、释放 `tools.guard`、孤儿快照清理与原生 `dsh.bundle` 毕业 |
| 代理工具 | `graft_search` / `graft_read_section` / `graft_inspect` | 零依赖中英文 BM25 检索（排除隔离区）、防路径穿越读取分片/参考文档（带 `recoveryHint`）、本地审计 |
| 代理工具 | `graft_run_script` / `graft_run_forked` | SHA-256 审批 + 执行前 TOCTOU 二次校验 + `DSH_*` 环境变量擦除；`context: fork` 只读子代理隔离 |

完整架构与安全威胁模型见 [ARCHITECTURE.md](ARCHITECTURE.md) 与 [SECURITY.md](SECURITY.md)。

## 配置说明

| 键 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `dshHome` | `$DSH_HOME` 或 `~/.dsh` | 内容寻址仓库与默认锁文件的根目录 |
| `lockfilePath` | `<dshHome>/skill-graft/dsh-skills-lock.json` | 自定义锁文件路径；设为 `null` 或 `false` 时禁用磁盘持久化 |
| `telemetryPath` | `<dirname(lockfilePath)>/telemetry.json` | 7 天遥测持久化路径；设为 `null` 或 `false` 时仅保留内存态 |
| `storeRoot` | `<dshHome>/skill-graft/store` | 内容寻址仓库目录（自动创建为 `0o700`） |
| `autoHydrate` | `true` | 启动时自动从锁文件恢复已嫁接技能与信任等级 |
| `projectionStateSchema` | `undefined` | 可选 Zod schema；传入时向宿主 `ctx.sessionProjections` 注册持久化折叠器 |
| `volatileConfig.defaultTimeoutMs` | `30000` | 远程拉取与脚本审批默认超时（毫秒） |
| `volatileConfig.catalogBudgetChars` | `8000` | 技能目录索引字符预算 |
| `volatileConfig.graduationCallThreshold7d` | `20` | 7 天调用次数达到该阈值时提示原生毕业 |
| `volatileConfig.graduationScriptThreshold7d` | `10` | 7 天脚本执行次数达到该阈值时提示原生毕业 |

完整类型定义见 [types.d.ts](types.d.ts)。

## 开发与许可

```bash
# 运行全部单元测试与 11 语 README 同步校验
npm run check

# 单独运行端到端冒烟测试
npm run test:e2e
```

- **运行环境**：Node `^24.22.3 || >=26.13.1`，DSH `^0.4.1-alpha.1`
- **声明权限**：`fs:read`、`fs:write`、`subprocess`、`network:egress`、`credentials:read`、`system-prompt:write`、`tools:register`
- **开源协议**：[Apache-2.0](LICENSE)
