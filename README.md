# dsh-skill-graft

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-3366CC?style=flat-square&labelColor=2B3245)](LICENSE)
[![DSH plugin](https://img.shields.io/badge/dsh--plugin-✅-green)](https://github.com/topics/dsh-plugin)
[![Node](https://img.shields.io/badge/node-%5E24.22.3%20%7C%7C%20%3E%3D26.13.1-339933?style=flat-square&labelColor=2B3245)](#兼容性)

**把外部 Skill 生态安全嫁接到 DeepSeek Harness——安全审计入库、PTC 适配、超长防截断分片、硬权限护栏与高频原生毕业。**

*DSH 0.4.x native runtime for safely grafting external Agent Skills (`SKILL.md`, `skills.sh`, `/.well-known/skills/`, ClawHub, Claude Code plugins, and Cursor `.mdc`) with PTC adaptation, anti-truncation chunking, supply-chain security gates, monotonic `tools.guard`, SHA-256 script approval, and native `dsh.bundle` graduation.*

<!-- automd:compat -->
> 兼容性：DSH `^0.4.1-alpha.1`（已对齐默认 PTC `run_code` 模式与 Cordis 4.3）· Node `^24.22.3 || >=26.13.1` · Apache-2.0 · Cordis ID `perrylink-skill-graft` · 最近核验 `dsh-v0.4.1-alpha.1`（2026-12-30）· 社区插件，与 DeepSeek 官方无关
<!-- /automd:compat -->

[简体中文](README.md) · [English](README.en.md) · [Español](README.es.md) · [Português](README.pt.md) · [हिन्दी](README.hi.md)

```sh
dsh plugin --profile web add dsh-skill-graft
```

> **前 5 分钟无焦虑验活卡**：① 零配置开箱即用，锁文件默认写入 `~/.dsh/skill-graft/dsh-skills-lock.json`（`0o700`/`0o600`），不污染当前项目根目录；② 命中高危静态规则的外部技能默认进入 `quarantined` 隔离区（模型不可自动发现），带脚本技能执行前强制弹出 SHA-256 哈希审批卡片并擦除 `DSH_*` 环境变量；③ 冷重启 DSH 后自动从锁文件恢复已嫁接技能、信任等级与脚本审批记录。

### 装完后第一句试试

> 输入 `/graft add local:<你的技能目录>` 审计并导入本地 `SKILL.md` / `.mdc`，随后输入 `/graft info <name>` 查看审计、分片与遥测详情，或在对话中让模型调用 `graft_search` 检索已嫁接技能。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-skill-graft-flow-v5-dark.svg">
  <img alt="dsh-skill-graft 架构流程" src="docs/assets/dsh-skill-graft-flow-v5-light.svg" width="100%">
</picture>

## 它是什么

`dsh-skill-graft` 是面向 DeepSeek Harness（DSH）`0.4.x` 的零第三方依赖纯主机端插件，负责把外部 Agent Skill 生态——GitHub 仓库、`skills.sh`、`/.well-known/skills/`、ClawHub、Claude Code（含插件包）与 Cursor `.mdc` 规则——安全、确定性地接入 DSH 原生能力体系。

**分工先说清楚：基础执行安全交给官方 sandbox，通用内容拦截交给 `dsh-defend` / `dsh-security-pack`，外部 Skill 的安全入库、PTC 适配、分片与毕业交给本包。**

本插件不覆写系统提示词前缀，不接管或覆盖 DSH 内置技能（同名自动消歧为 `graft-<source>-<name>`），也不引入独立 Web UI 面板造成多入口割裂，全部复用 DSH 原生 Skills、PTC 工具、斜杠命令与审批卡片。

## 三步上手

### 1. 安装插件

```sh
# 从 npm 安装（发布后推荐）
dsh plugin --profile web add dsh-skill-graft

# 或从本地仓库目录安装（当前开发/验证推荐）
dsh plugin --profile web add D:\DSHproject\repos\dsh-skill-graft --ignore-scripts
```

### 2. 最小配置（默认零配置可用）

安装即生效，无需手动配置。如需在 profile patch 中显式指定锁文件路径、内容寻址仓库目录或热配置预算，可按需覆盖：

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

### 3. 验证与卸载

```sh
# macOS / Linux
dsh --profile web --dump-config | grep -A3 'id: perrylink-skill-graft'

# Windows PowerShell
dsh --profile web --dump-config | Select-String -Pattern 'id: perrylink-skill-graft' -Context 0,3

# 会话内运行 /graft list 验证命令挂载
# 卸载：dsh plugin --profile web remove dsh-skill-graft（保留 ~/.dsh/skill-graft/ 下的锁文件与仓库）
```

### 运行时开销与权限速览

| 维度 | 说明 |
| --- | --- |
| 挂载组件 | `GraftSkillProvider`（rank `250`）、对外服务 `perrylinkSkillGraft`（双轨 `provideServiceCompat`）、5 个双模工具（`graft_*`）、`/graft` 命令、会话级 `ctx.tools.guard`、双层 KV-Cache `ctx.systemPrompt.context`（`order: 130/260` + `order: 265` 抗压缩锚点，`interpolate: false`） |
| 声明权限 | `fs:read`、`fs:write`、`subprocess`、`network:egress`、`credentials:read`、`system-prompt:write`、`tools:register` |
| 声明标签 | `prompt-modification`（仅用于双层 `.mdc` 规则与 `<active_grafted_skills>` 抗压缩锚点追加，不改写系统提示词前缀） |
| 持久化路径 | `~/.dsh/skill-graft/store/<sha256>/`（`0o700`）、`dsh-skills-lock.json`（`0o600`，原子写入）与 7 天遥测 `telemetry.json`（`0o600`，原子写入） |
| 运行时依赖 | 零第三方运行时依赖（纯 Node ESM，导出零依赖同步 Standard Schema V1 `schema`，可选 `@deepseek-ai/cordis` peer 依赖；`abortSignalAny=0` 零监听泄漏） |

### 从 DSH Desktop 市场安装

所有 PerryLink 插件均可在 DSH Desktop 内置市场中浏览：**市场 → 来源 → 添加来源 → 粘贴** `https://perrylink-dsh-catalog.perrylink.workers.dev/catalog-source.json` **→ 选中**。安装仍需通过市场的 npm 身份校验与你的确认。

## 核心能力

- **多源发现与安全拆包**：支持深度 `<= 4` 的嵌套 `**/SKILL.md` 发现、完整多行 YAML 列表/块标量解析、Cursor `.cursor/rules/*.mdc` 及独立 `.mdc` 目录直接导入（按文件名命名）、Claude Code 插件安全拆包（仅提取 `skills/` 与 `commands/`，剔除 `hooks`/`monitors`/`bin`/`workflows`），以及 `GIT_CONFIG_NOSYSTEM=1` 隔离浅克隆、参数白名单校验与 40 位 SHA 精确拉取；ClawHub 自动剥离 `install`/`postinstall`/`requires.bins` 指令并强制入隔离区。
- **Layer 1 供应链闸门与原子 v2 锁文件**：入库前执行 `SEC-001`–`SEC-011` 静态扫描，硬拦截路径穿越、符号链接越界、意外 `node_modules/`、Unicode bidi/隐藏字符（放行合法文件首部 UTF-8 BOM）、`curl \ | sh` 跨行管道、PowerShell `iwr/irm | iex`（含反引号续行与 `-enc`）及 `base64 -d | sh`；锁文件与遥测统一走 `writeFileAtomic` 串行原子写入。
- **中英文 BM25 检索、PTC 适配与防截断分片**：`graft_search` 内置零依赖字段加权 BM25（支持英文词干与中文双字切分）；自动检测 `run_code` PTC 模式并追加 `tools.*` SDK 尾注；正文超过 `6,000` 字符时按标题或 3,500 字符窗口分片，`graft_read_section` / `graft_run_script` 失败时附带可执行的 `recoveryHint` 恢复提示。
- **会话级单调硬护栏、双层 KV-Cache `.mdc` 与抗压缩锚点**：`ctx.tools.guard()` 合并全局与会话作用域并自动绑定真实 `skill` 激活（带 128 会话 LRU）；`.mdc` 拆分为静态前缀槽（`order: 130` `alwaysApply`）与动态尾部槽（`order: 260` `globs`，支持 Windows/POSIX 路径归一化与 `**` 匹配），并新增 `order: 265` `<active_grafted_skills>` 槽位在上下文压缩后保留已激活技能与未读分片。
- **SHA-256 脚本审批与隔离 Fork 运行**：`graft_run_script` 校验 `realpath` 收容于 `scripts/` 内，首次执行经 `ctx.userQuestions.ask` 弹出带 SHA-256 摘要与倒计时的审批卡片，运行时擦除 `DSH_*` 等宿主敏感环境变量（Windows 下保留 `SystemRoot`/`COMSPEC`/`PATHEXT`）并支持 LEV-7 后台 Jobs；`graft_run_forked` 为 `context: fork` 技能创建带只读 `tools.guard` 的隔离 DSH 子代理。
- **持久化遥测与可运行原生毕业**：7 天使用遥测持久化到 `~/.dsh/skill-graft/telemetry.json`；`/graft graduate` 复制 `scripts/` 与 `SKILL.md` 并生成经 `ctx.subprocess.spawn` 可直接运行的原生 `dsh.bundle` 插件（默认不遮蔽原嫁接技能，传入 `--mask` 后再写入 `graduatedBundle`）。

## 工作原理

1. **审计与入库（Audit & Admit）**：`/graft add <spec>` 拉取或扫描目标目录，运行 Layer 1 静态安全规则，计算 v2 SHA-256 哈希并复制至 `~/.dsh/skill-graft/store/<hash>/`，将来源、信任等级与哈希写入 `~/.dsh/skill-graft/dsh-skills-lock.json`。
2. **规范化与路由（Normalize & Route）**：宽松解析 `SKILL.md` / `.mdc` 元数据，展开 `${CLAUDE_SKILL_DIR}` / `${CLAUDE_PLUGIN_ROOT}` / `${CLAUDE_PROJECT_DIR}` / `${user_config.*}` / `$ARGUMENTS`，记录有损字段（`droppedFields`）；普通技能注册到 `GraftSkillProvider`（rank `250`），被动 `.mdc` 规则按 `globs` 命中条件经 `ctx.systemPrompt.context` 同步追加。
3. **受控执行（Guard & Run）**：加载含 `disallowed-tools` 的技能时自动激活 `ctx.tools.guard()` 硬拦截；调用 `graft_run_script` 时校验脚本哈希审批并在最小环境变量白名单下经 `ctx.subprocess.spawn` 运行；`context: fork` 技能路由至只读子代理。
4. **冷重启与毕业（Hydrate & Graduate）**：DSH 重启时自动从锁文件恢复所有条目与审批哈希；达到 7 天高频阈值后可通过 `/graft graduate <name> <outputDir>` 毕业为原生 `dsh.bundle`。

完整架构、六类原型路由与接口契约见 [ARCHITECTURE.md](ARCHITECTURE.md)。

## 命令与工具

所有工具均满足 DSH `0.4.x` PTC 契约：`additionalProperties: false`、单行 `description <= 200` 字符、结构化 `output.schema` + `output.render` 与显式 `isConcurrencySafe`。

| 入口类型 | 名称 | 并发安全 / 审批 | 作用说明 |
| --- | --- | --- | --- |
| 斜杠命令 | `/graft add <spec>` | 写锁文件 | 从 `local:`、`github:`、`skills.sh:`、`/.well-known/skills/` 或 `clawhub:` 审计并导入 Skill（支持带引号空格路径） |
| 斜杠命令 | `/graft list` | 只读 | 列出已嫁接 Skill、原型、信任等级与分片状态 |
| 斜杠命令 | `/graft info <name>` | 只读 | 查看单个 Skill 的来源、分片规模、禁用工具、有损字段与 7 天遥测统计 |
| 斜杠命令 | `/graft update [name]` | 写锁文件 | 重新拉取/审计并刷新单个或全部已嫁接 Skill |
| 斜杠命令 | `/graft deactivate [name]` | 内存态 | 释放当前会话或全局激活的 `disallowed-tools` 硬权限护栏 |
| 斜杠命令 | `/graft audit <dir>` | 只读 | 对指定本地目录执行 Layer 1 静态安全审计与 v2 SHA-256 计算 |
| 斜杠命令 | `/graft trust <name> <tier>` | 写锁文件 | 热更新信任等级（`quarantined` / `sandboxed` / `trusted`）并持久化 |
| 斜杠命令 | `/graft remove <name>` | 写锁文件 | 移除已嫁接 Skill 注册项、释放护栏并同步清理锁文件 |
| 斜杠命令 | `/graft gc [--dry-run]` | 写磁盘 | 清理 `~/.dsh/skill-graft/store/` 中无引用的 64 位哈希孤儿快照（保留所有锁文件/内存态引用与非哈希目录） |
| 斜杠命令 | `/graft graduate <name> <outDir> [--mask]` | 写磁盘 | 将高频 Skill（含 `scripts/`）编译为可直接运行的 DSH `0.4.x` 原生 `dsh.bundle`；加 `--mask` 后遮蔽原嫁接条目 |
| 代理工具 | `graft_search` | 并发安全 | 零依赖中英文 BM25 字段加权检索已嫁接 Skill（默认排除 `quarantined`） |
| 代理工具 | `graft_read_section` | 并发安全 | 按 `sectionId` 读取超长分片（冷缓存自愈 + 失败返回 `recoveryHint`）或读取 `references/` 附带文档 |
| 代理工具 | `graft_inspect` | 并发安全 | 对本地 Skill 目录执行 Layer 1 静态审计与哈希计算 |
| 代理工具 | `graft_run_script` | 非并发安全 · 需审批 | 在清理环境后的沙箱中执行 SHA-256 审批脚本（支持后台 Jobs、`fiber.signal` 取消与 `recoveryHint`） |
| 代理工具 | `graft_run_forked` | 并发安全 | 在只读 `tools.guard` 隔离的 DSH 子代理中运行 `context: fork` 技能 |

### 示例

斜杠命令导入与查看：

```text
> /graft add local:C:\path\to\smoke-readonly-sop
Admitted (1): smoke-readonly-sop [sandboxed]

> /graft list
Grafted skills (1):
- smoke-readonly-sop [sandboxed] (script-automation, chunked)
```

工具调用成功分支（读取 `references/` 附带文档）：

```json
{"name": "smoke-readonly-sop", "referencePath": "references/checklist.md"}
```

```text
Section references/checklist.md: checklist.md (123 chars)
```

工具调用拦截分支（尝试路径穿越读取上级目录）：

```json
{"name": "smoke-readonly-sop", "referencePath": "../SKILL.md"}
```

```text
Section or reference not found
```

## 配置

常用插件配置与热配置键（完整类型定义见 [types.d.ts](types.d.ts)）：

| 配置键 | 默认值 | 说明 |
| --- | --- | --- |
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

## 安全边界、权限与已知限制

- **进程共享与网络边界**：DSH 插件与宿主共享进程，`ctx.sandbox` 约束子进程文件写入边界而非 OS 级网络防火墙。静态规则、最小环境变量白名单与 `quarantined` 隔离区可显著降低供应链投毒与提示词注入风险，但无法在进程内证明第三方脚本绝对无外联行为。详细威胁模型见 [SECURITY.md](SECURITY.md)。
- **诚实能力声明**：`dsh.capabilities` 按实际触发面声明 `["fs:read", "fs:write", "subprocess", "network:egress", "credentials:read", "system-prompt:write", "tools:register"]`，并标注 `dsh.labels: ["prompt-modification"]`。其中 `system-prompt:write` 与 `prompt-modification` 仅用于通过 `ctx.systemPrompt.context` 按 `globs` 命中条件追加 Cursor `.mdc` 被动项目规则，绝不覆写基础系统提示词前缀或 `AGENTS.md`。
- **凭据与环境变量隔离**：`${user_config.*}` 仅通过 `ctx.credentials.resolve` 单次解析注入，绝不落盘到锁文件；脚本执行前剥离 `DSH_*`、`OPENAI_*`、`ANTHROPIC_*` 等宿主敏感环境变量。
- **动态脚本审批**：每个脚本按内容 SHA-256 绑定审批记录；脚本文件一旦被修改，原有审批立即失效并重新触发人工确认。

## 兼容性

| 方面 | 状态 |
| --- | --- |
| DeepSeek Harness | `^0.4.1-alpha.1`（已通过 `DSC-14` `DSH-ENTRY runtime` 运行时门禁、8 步 E2E 与 `web` profile PTC 真机冒烟验收：`/graft add/list/info/deactivate`、BM25 `graft_search`、`references/` 分片与防穿越、`recoveryHint`、`graft_run_script` SHA-256 审批与环境擦除、会话级 `ctx.tools.guard` 硬拦截） |
| Node.js | `^24.22.3 \|\| >=26.13.1` |
| Cordis ID | `perrylink-skill-graft`（Cordis 4.3 兼容并前瞻对齐 `4.0.0-rc.17`：双轨 `provide`、同步 Standard Schema V1 `schema`、`fiber.signal` 零泄漏取消） |
| 平台 | Windows、macOS、Linux（纯 Node ESM，零原生二进制依赖） |
| 模型 | 任意（支持默认 PTC `run_code` 模式与传统工具调用双模自适应） |

<!-- automd:compatible-skills -->
### 已验证兼容的外部 Skills 生态（278/311 仓库，89.4%）

在独立沙盒中对 **311 个去重外部仓库**（GitHub 高星、Claude 生态、WorkBuddy、ClawHub、Cursor `.mdc`、`skills.sh`）完成了自动化安全审计与端到端检索验证：**278 个仓库兼容通过（89.4%，排除大仓超时后 89.4%）**，累计安全入库 **18,354+ 个单体 Skill**，零未解决解析/运行时缺陷。

- 代表性已验证仓：`github:mattpocock/skills` (39) · `github:obra/superpowers` (15) · `github:multica-ai/andrej-karpathy-skills` (2) · `github:DietrichGebert/ponytail` (15) · `github:anthropics/skills` (18) · `github:nextlevelbuilder/ui-ux-pro-max-skill` (13)
- 完整清单与一键 `/graft add` 命令见：[docs/COMPATIBLE_SKILLS.md](docs/COMPATIBLE_SKILLS.md)
<!-- /automd:compatible-skills -->

## FAQ

**导入外部 Skill 会污染我当前项目的根目录吗？重启 DSH 后列表会丢失吗？**
不会。零配置下锁文件默认写入 `~/.dsh/skill-graft/dsh-skills-lock.json`（`0o600`），技能副本存放在 `~/.dsh/skill-graft/store/<sha256>/`（`0o700`），不会在你的项目仓库里生成 `dsh-skills-lock.json`。DSH 冷重启时插件会自动从该锁文件恢复全部已嫁接技能、信任等级与脚本审批哈希。

**外部 Skill 和 DSH 内置技能同名会冲突或覆盖吗？**
不会。`GraftSkillProvider` 优先级（rank `250`）低于宿主内置技能，且检测到与已有非本插件技能同名时会自动消歧重命名为 `graft-<source>-<name>`。

**从 ClawHub 或第三方仓库导入带安装脚本或可疑命令的技能会自动执行吗？**
不会。入库前强制经过 Layer 1 静态安全扫描，命中 `curl | sh`、路径穿越、符号链接越界或隐藏字符等硬规则直接拒收；ClawHub 的 `install`/`postinstall` 指令会被静默剥离并强制进入 `quarantined` 隔离区；任何 `scripts/` 脚本首次执行都必须通过人工 SHA-256 审批卡片。

**为什么没有单独提供一个 Web UI 管理面板？**
DSH 宿主已有原生 Skills 视图与审批卡片，生态中也有统一能力面板；再叠加独立 Web UI 反而会制造多入口割裂与维护负担。当前聚焦 `/graft` 斜杠命令、5 个双模 PTC 工具与宿主原生审批卡片，保持零冗余交互。

## 生态与互操作

`dsh-skill-graft` 属于 PerryLink DeepSeek Harness 插件家族：

- **承接 `dsh-claude-move` 的外部 Skill 演进**：`dsh-claude-move` 进入 180 天 Timed-Sunset 窗口后，跨会话同步由 `dsh-session-sync` 承接，持续的外部 Skill 发现、安全审计与嫁接由 `dsh-skill-graft` 承接。
- **与安全/记忆插件正交协作**：可与 `dsh-defend` / `dsh-security-pack`（内容注入与密钥防护）、`dsh-memento`（跨会话长期记忆）及 `dsh-checkpoint-rewind`（三态检查点回滚）并行挂载，零服务键冲突。

## 开发与许可证

```sh
npm test
```

> 自动化测试位于 `test/v01-core.test.mjs` 与 `test/v02-v10-full.test.mjs`（34 项核心、安全与 Cordis 前瞻回归用例），端到端验证与真机冒烟脚本位于 `scripts/e2e-smoke.mjs` 与 `scripts/prepare-lab-smoke.mjs`。

基于 **Apache-2.0** 许可证开源（见 [LICENSE](LICENSE)）。
