# dsh-skill-graft

**面向 DeepSeek Harness（DSH）`0.4.x` 的原生外部 Skill 嫁接运行时、安全网关与原生插件毕业引擎。**

把 GitHub、`skills.sh`、ClawHub、Claude Code（含插件包）与 Cursor（`.mdc`）的外部 Skill 安全嫁接到 DSH `0.4.x`（Cordis 4.3 + `preset-ptc`），在不改写系统提示词的前提下，用 DSH 原生能力完成 PTC 工具映射、长文档防截断分片、硬工具拦截、无损冷恢复投影、隔离执行与高频 Skill 原生毕业。

## 快速安装

```bash
dsh plugin --profile web add dsh-skill-graft
```

## 已实现的核心模块（`v0.1` – `v1.0` 核心层）

- **Cordis 4.3 `GraftSkillProvider`（rank `250`）**：单条故障隔离、150ms 防抖批量失效、与内置技能（如 `computer-use`）同名自动消歧为 `graft-<source>-<name>`。
- **六类分型与规范化引擎（`src/normalizer/`）**：宽松解析标准 `SKILL.md` 与 Cursor `.mdc`，自动展开 `${CLAUDE_SKILL_DIR}` / `${CLAUDE_PLUGIN_ROOT}` / `${CLAUDE_PROJECT_DIR}` / `${user_config.*}` / `$ARGUMENTS`，输出透明有损报告（`droppedFields`）与六类原型路由。
- **PTC-First 适配与抗截断分片**：自动检测 `run_code` PTC 模式并追加确定性 `tools.*` SDK 映射尾注；正文超过 `6,000` 字符时自动拆分为首屏目录（`<= 4,000` 字符）+ `graft_read_section` 按需读取，避免触发 DSH `8,192` 字符工具结果裁剪。
- **Layer 1 供应链安全闸门与内容寻址仓库（`src/security/`、`src/lockfile/`）**：拦截路径穿越/符号链接越界、意外 `node_modules/`、Unicode bidi/隐藏字符、`curl | sh` 等硬风险（`SEC-001`–`SEC-010`）；高危告警自动打入 `quarantined`（`modelInvocable: false`，仅限手动 `/name` 触发）；目录级 SHA-256 锁文件与 `skills.sh` v2 算法互通，仓库目录强制 `0o700`。
- **多源发现与隔离导入（`src/importers/`）**：支持深度 `<= 4` 的嵌套 `**/SKILL.md` 发现、Cursor `.cursor/rules/*.mdc` 规则发现与 glob 被动规则路由（`src/provider/passive-rules.mjs`）、Claude 插件安全拆包（仅提取 `skills/` 与 `commands/`，剔除 `hooks`/`monitors`/`bin`/`workflows`），以及 `GIT_CONFIG_NOSYSTEM=1` 隔离浅克隆与 40 位 commit 锁定。
- **硬权限护栏与冷恢复投影（`src/guard/tool-guard.mjs`）**：通过 `ctx.tools.guard()` 对 `disallowed-tools` 实施顺序无关的硬拦截；通过纯同步 `ctx.sessionProjections` 折叠器恢复会话级嫁接状态，零 `Session.append()` 事件写入。
- **脚本沙箱与隔离 Fork 运行器（`src/runner/`、`src/fork/`）**：`realpath` 限定在 `scripts/` 内、SHA-256 哈希绑定审批（`ctx.userQuestions.ask`）、`DSC-17` 单次凭据解析（`ctx.credentials.resolve`）、最小环境变量白名单（剥离 `DSH_*` 等宿主敏感变量），以及面向 `context: fork` 技能的只读子代理隔离执行（`ctx.agents.create`）。
- **热配置与原生毕业引擎（`src/config.mjs`、`src/graduate/`）**：`volatile()` 响应式信任等级与启停切换；7 天使用遥测 + 脚本 CLI 标志提取，一键把高频外部脚本 Skill 编译毕业为独立 DSH `0.4.x` `dsh.bundle` 原生插件并写回锁文件 `graduatedBundle`。

## 双模工具（`buildGraftTools`）

所有工具均强制 `additionalProperties: false`、单行 `description <= 200` 字符、结构化 `output.schema` + `output.render` 与 `isConcurrencySafe`：

| 工具名 | 并发安全 | 作用 |
| --- | --- | --- |
| `graft_search` | 是 | 按关键词、来源与原型检索已嫁接 Skill |
| `graft_read_section` | 是 | 按 `sectionId` 读取超长 Skill 分片，或按 `referencePath` 安全读取 `references/` 附带文档 |
| `graft_inspect` | 是 | 对本地 Skill 目录执行 Layer 1 静态安全审计与 v2 SHA-256 计算 |
| `graft_run_script` | 否 | 在清理环境后的沙箱中执行经哈希审批的 Skill 脚本，支持 LEV-7 后台 Jobs 委托 |
| `graft_run_forked` | 是 | 在只读 `tools.guard` 隔离的 DSH 子代理中运行 `context: fork` 技能 |

## 斜杠命令

- `/graft add <spec>`：从 GitHub、`skills.sh`、`/.well-known/skills/`、ClawHub 或本地目录审计并导入 Skill（自动入库并持久化锁文件）
- `/graft list`：列出已嫁接 Skill、原型、信任等级与分片状态
- `/graft audit <dir>`：对指定目录执行静态安全审计与哈希计算
- `/graft trust <name> <quarantined|sandboxed|trusted>`：热更新信任等级并持久化回锁文件
- `/graft remove <name>`：移除已嫁接 Skill 注册项并同步清理锁文件
- `/graft graduate <name> <outputDir>`：将高频 Skill 编译生成独立 DSH `0.4.x` 原生 `dsh.bundle`

完整架构与分型设计见 [ARCHITECTURE.md](ARCHITECTURE.md)。

## 安全与信任边界说明

DSH 插件与宿主共享进程，`ctx.sandbox` 约束子进程文件写入边界而非 OS 级网络防火墙；静态规则、最小环境变量白名单与 `quarantined` 隔离区可显著降低供应链投毒与提示词注入风险，但无法在进程内证明第三方脚本绝对无外联行为。

本插件 `dsh.capabilities` 按实际触发面诚实声明为 `["fs:read", "fs:write", "subprocess", "network:egress", "credentials:read", "system-prompt:write", "tools:register"]`，并标注 `dsh.labels: ["prompt-modification"]`。其中 `system-prompt:write` 与 `prompt-modification` 仅用于通过 `ctx.systemPrompt.context` 按 `globs` 命中条件追加 Cursor `.mdc` 被动项目规则，绝不覆写基础系统提示词前缀或 `AGENTS.md`。

## 本地测试

```bash
npm test
```

> 自动化测试用例位于 `test/v01-core.test.mjs` 与 `test/v02-v10-full.test.mjs`。
