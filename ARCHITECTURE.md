# `dsh-skill-graft` 架构设计文档（DSH `0.4.x` 原生基线）

- **文档版本**：`v0.2.0`（2026-12-30）
- **目标宿主**：DeepSeek Harness（DSH）`^0.4.1-alpha.1`（vendored `@deepseek-ai/cordis@4.3.0` + 前瞻兼容上游 `cordis@4.0.0-rc.17` `#518`；默认 `preset-ptc` 模式）
- **包标识**：npm 裸包名 `dsh-skill-graft` · Cordis 插件 ID `perrylink-skill-graft` · 对外服务 `perrylinkSkillGraft`（静态 `provide` + 双轨 `provideServiceCompat`）
- **运行时实现**：纯 Node ESM 零第三方运行时依赖（同步 Standard Schema V1 `schema`、`abortSignalAny=0` 零监听泄漏、`writeFileAtomic` 原子写入）
- **规范对齐**：`dsh-plugin-guide`（ENTRY / FLOW / BOOST）与 `dsh-standards`（`--scope security` `blocking 0`、`DSC-11` 通过、`--scope entry --entry-claim runtime` `DSC-14` `DSH-ENTRY runtime` PASS）

---

## 1. 产品定位、清单契约与生态边界

### 1.1 定位与差异化

`dsh-skill-graft` 定位为 **DSH `0.4.x` / PTC 时代的外部 Skill 安全嫁接运行时与原生插件晋升引擎**。核心理念是“嫁接（Graft）”而非简单转发：把 GitHub、`skills.sh`、ClawHub、Claude Code、Codex、Cursor 等外部生态的成熟 Skill 安全嫁接到 DSH `0.4.x` 这棵更强的砧木上，赋予其原宿主没有的 PTC 并发编排、硬权限拦截、沙盒隔离与凭据托管能力，并支持将高频外部 Skill 一键晋升为强类型原生 `dsh.bundle` 插件。

### 1.2 运行时与最小权限契约

- **安装命令（裸包名）**：`dsh plugin --profile web add dsh-skill-graft`
- **Node 与 DSH 范围**：
  - `engines.node`: `^24.22.3 || >=26.13.1`
  - `engines.dsh`: 锁定 `^0.4.1-alpha.1`（已通过 `dsh-standards --host-version 0.4.1-alpha.1` `DSC-02` 兼容性验证）
  - `peerDependencies`: 严格依赖 `@deepseek-ai/cordis`（绝不引入公开 npm 的 `cordis`）
- **最小权限声明（`DSC-11` / `DSC-16` / `DSC-18`）**：
  - `dsh.capabilities`: `["fs:read", "fs:write", "subprocess", "network:egress", "credentials:read", "system-prompt:write", "tools:register"]`
  - `dsh.labels`: `["prompt-modification"]`
  - **严格 append-only 双层 KV-Cache 注入边界**：`system-prompt:write` 与 `prompt-modification` 仅用于通过 `ctx.systemPrompt.context`（`interpolate: false`）注册静态前缀槽（`order: 130` `alwaysApply` `.mdc`）、动态尾部槽（`order: 260` `globs` 命中 `.mdc`）与抗压缩锚点槽（`order: 265` `<active_grafted_skills>`），绝不覆写基础系统提示词前缀或 `AGENTS.md`。
  - **UI 边界**：`v0.1`–`v1.0` 不另建独立 Web 管理面板（避免与宿主原生 Skills 及 `dsh-capability-menu` 造成多入口割裂），全部交互通过 `/graft` 斜杠命令与 `ctx.userQuestions.ask()` 原生审批卡片完成；只读体检槽位列为后续按需可选项。

### 1.3 与周边生态的清晰边界

| 周边组件 / 竞品 | 协作或分工边界 |
| :--- | :--- |
| **`dsh-capability-menu`**（153★，`0.4.0-rc.2`） | 通过标准 `ctx.skills`（rank `250`）和平共存、互不抢权；三档全局可见性管理交由其负责，本插件专注嫁接、安全、分型适配与晋升 |
| **`dsh-claude-move`**（PerryLink 日落插件） | `dsh-claude-move` 在 180 天日落窗口内仅做历史会话只读搬家；在文档与 `/move` 提示中将持续复用外部 Skill 的用户导流至 `dsh-skill-graft` |
| **`npx skills`**（`vercel-labs/skills`） | 锁文件 `dsh-skills-lock.json` 与其 v2 目录级 SHA-256 算法完全互通，补齐其对 DSH `0.4.x`、PTC 与脚本沙盒的空白 |
| **高危宿主私货** | 明确不自动执行 Claude Code `hooks/hooks.json`、后台 `monitors`、`bin/` PATH 注入及 ClawHub `brew`/`uv`/`go` 自动安装，统一输出透明有损报告 |

---

## 2. 分层架构、目录树与 `@perrylink/dsh-core` 映射

```text
dsh-skill-graft/
├── package.json                  # dsh.bundle + capabilities + engines.dsh + peerDependencies
├── cordis.patch.yml              # 挂载 perrylink-skill-graft
├── ARCHITECTURE.md               # 本架构基线文档
├── src/
│   ├── index.ts                  # Cordis 入口：ctx.inject / ctx.effect / 导出 ctx.skillGraft
│   ├── types.ts                  # 强类型契约与 JSON Schema（零 additionalProperties: true）
│   ├── config.ts                 # volatile() 热配置定义（信任级别、开关、目录预算）
│   ├── importers/                # 多源拉取（复用 @perrylink/dsh-core/adapter/transport）
│   │   ├── github.ts             # 单仓与多级嵌套仓 **/SKILL.md 发现、40 位 commit 钉死
│   │   ├── skills-sh.ts          # skills.sh 索引与 /.well-known/skills/ 解析
│   │   ├── clawhub.ts            # ClawHub 清单解析（默认进隔离区，不跑 install 声明）
│   │   ├── local-agents.ts       # 只读扫描 ~/.claude/skills、.cursor/rules/*.mdc、Codex 等
│   │   └── claude-plugin.ts      # 拆包器：仅吸纳 skills/ + commands/ + 便携 MCP 声明
│   ├── lockfile/                 # 与 skills.sh v2 互通的锁文件与内容寻址存储
│   │   ├── hasher.ts             # LF 归一化 + UTF-8 路径排序 SHA-256
│   │   └── store.ts              # <dshHome>/skill-graft/store/<sha256>/（0o700 权限）
│   ├── security/                 # 复用 @perrylink/dsh-core/rule/runner
│   │   ├── rules.ts              # Layer 1 静态安全规则（隐藏字符/ZIP-slip/投毒特征/凭据外传）
│   │   └── quarantine.ts         # 三级信任状态机（quarantined / sandboxed / trusted）
│   ├── normalizer/               # 规范化、分型路由与抗截断引擎
│   │   ├── frontmatter.ts        # 标准 YAML + .mdc 宽松解析 + 冲突命名空间消歧
│   │   ├── classifier.ts         # 六类外部 Skill 自动分型器
│   │   ├── ptc-adapter.ts        # 感知 PTC/原生模式，注入确定性 tools.* SDK 映射尾注
│   │   └── section-chunker.ts    # >6,000 字符长 Skill 章节索引化，防 8,192 压缩截断
│   ├── search/bm25.mjs           # 零依赖中英文 BM25 字段加权检索引擎（name 3x / archetype 2x / desc 1x）
│   ├── provider/                 # DSH SkillProvider（rank 250，指纹缓存）+ 双层 KV-Cache .mdc + 抗压缩锚点
│   ├── guard/                    # 全局+会话并集 ctx.tools.guard() 硬拦截（128 会话 LRU）与投影单元
│   ├── fork/                     # 基于 ctx.agents.create() 的只读隔离通道（支持 fiber.signal 取消）
│   ├── runner/                   # graft_run_script：沙盒 + 凭据擦除 + 哈希审批 + 后台 Jobs + recoveryHint
│   ├── graduate/                 # /graft graduate：复制 scripts/ 生成可运行 dsh.bundle + 原子 7 天遥测
│   ├── runtime.mjs               # Cordis 4.3/4.0-rc.17 双轨 provideServiceCompat、combineAbortSignals（abortSignalAny=0）
│   └── commands.mjs              # 斜杠命令注册（/graft add|list|info|update|deactivate|audit|trust|remove|gc|graduate）
├── scripts/e2e-smoke.mjs         # 8 步全链路真实子进程端到端冒烟验收脚本
└── test/                         # 34 项单元、安全、效果与 Cordis 前瞻回归测试
```

### `@perrylink/dsh-core` 复用映射

| `@perrylink/dsh-core` 子路径 | 在 `dsh-skill-graft` 中的职责 |
| :--- | :--- |
| `./runtime/fs-compat` | 封装 `0.4.0-rc.2` / `0.4.1-alpha.1` 的 `FsWriteOptions { createMode }` 与 `0o700` 目录权限 |
| `./runtime/lifecycle` | `withScopedAbort`、`ctx.fiber?.signal` 取消传播与命名 `ctx.effect(fn, 'skill-graft:*')` |
| `./runtime/result` | 所有模型工具统一输出结构化 `{ ok, data, summary }` 并配齐 `output.schema` / `output.render` |
| `./runtime/io-cache` | 锁文件解析结果、分片目录索引与规范化正文的内存缓存 |
| `./runtime/telemetry` | 统计每条外部 Skill 的 7 日调用次数与脚本频次，驱动 `/graft graduate` 推荐 |
| `./adapter/transport` | GitHub / `skills.sh` / ClawHub 远程拉取（统一超时、重试与取消） |
| `./rule/types` & `./rule/runner` | 驱动导入前静态安全扫描规则集，输出结构化 `SecurityFinding[]` |

---

## 3. 深度挖掘：充分利用 DSH `0.4.x` 六大高阶原生能力

对照 `dsh-plugin-guide/docs/boost.md`（LEV-1..8）与 `composition.md`，本插件直接接入六项 DSH `0.4.x` 原生原语：

1. **运行时硬权限拦截（`ctx.tools.guard()` + `ctx.tools.restrict()`）**：
   - 当外部 Skill 声明 `disallowed-tools` 或被归类为只读审查类时，在其激活期间自动挂载顺序无关的 `ctx.tools.guard()`，即使在 PTC `run_code` 内部发起嵌套工具调用也能硬拦截。
2. **冷恢复不丢状态的会话真相（`ctx.sessionProjections`）**：
   - 严禁通过 `Session.append()` 写入自定义事件污染会话日志。通过纯函数、同步折叠的 `ctx.sessionProjections` 单元，从标准会话事件中实时推导“本会话已激活外部 Skill、已读章节集合、生效中的 `tools.guard` 规则”，实现零轮询、跨重启 100% 精确冷恢复。
3. **隔离子代理复活 `context: fork`（`ctx.agents.create()` / `subagent`）**：
   - 对声明 `context: fork`、`agent: Explore|Plan` 或高噪声分析型的外部 Skill，提供 `graft_run_forked` 在隔离的 `agent.ctx` 中挂载该 Skill 与只读 `tools.guard` 执行，主会话仅接收精炼结论，杜绝上下文污染。
4. **PTC `scoped-repl` 并发编排 + 后台 Jobs（LEV-7）**：
   - `graft_run_script` 输出紧凑结构化 JSON（配齐 `output.schema`），只读脚本显式标 `isConcurrencySafe: true`。在默认 `preset-ptc` 下，模型可在单次 `run_code` 中用 TypeScript 并发调用并内存聚合结果；长耗时脚本转入 DSH 后台 **Jobs** 并绑定 `ctx.fiber?.signal` 取消信号，避免超时。
5. **`volatile()` 热配置 + `systemPrompt.context`（LEV-3 / LEV-6）**：
   - 信任分级切换（`quarantined ↔ sandboxed`）、单条 Skill 启停与目录预算全部使用 `volatile()` + `.get()`，修改配置不重启插件、不断开会话。
   - Cursor `.cursor/rules/*.mdc` 等被动项目规则不挤占 `ctx.skills` 目录，而是通过 `systemPrompt.context` 或 `agent/pre-step` 按 `globs` 命中条件轻量注入，保持系统提示词前缀字节稳定。
6. **`ctx.credentials` 凭据托管 + 内置同名冲突自动消歧（`DSC-17` & `composition.md`）**：
   - OpenClaw `requires.env` 与 Claude `${user_config.KEY}` 直接映射为 DSH 原生 `credentialRef`：UI 仅通过 `ctx.credentials.describe()` 展示是否已配置，运行期单次 `resolve()` 按需注入子进程，磁盘零明文。
   - 挂载前探测高优先级层与内置技能（如 `0.4.x` 默认提供的 `computer-use` / Office 技能），若撞名则自动派生命名空间别名（如 `graft-<source>-<name>`）并在 UI 标注，防止静默遮蔽。

---

## 4. 六类外部 Skill 分型路由矩阵

`normalizer/classifier.ts` 在导入期自动识别外部 Skill 类型，并按 `forms.md`“用最轻但够用的形态”原则路由至最优 DSH 原生组合：

| Skill 类型 | 典型来源 | DSH `0.4.x` 原生承载组合 | 核心体验提升 |
| :--- | :--- | :--- | :--- |
| **1. 被动项目规则类** | Cursor `.mdc`、编码规范、审批红线 | 宽松解析 `globs` → `systemPrompt.context` / `agent/pre-step` 条件注入 | 不占 `ctx.skills` 预算，保住 KV-cache 前缀，命中文件才生效 |
| **2. 长流程 SOP / 研报类** | >6,000 字符 `SKILL.md`、多 `references/` 指南 | 章节分片器（首屏 ≤4,000 字符）+ `graft_read_section` + `ctx.sessionProjections` | 彻底免疫 `8,192` 字符压缩截断，冷恢复不丢阅读进度 |
| **3. 独立分析 / Fork 类** | 声明 `context: fork` / `Explore` / `Plan` 的 Skill | `ctx.agents.create()` / `subagent` 隔离执行 + 只读 `ctx.tools.guard()` | 主会话零污染，且权限边界比原宿主更硬 |
| **4. 脚本自动化 / 数据类** | 附带 `scripts/*.py/.js/.sh` 的解析、对账、批处理 Skill | `graft_run_script` + PTC `run_code` 并发编排 + 后台 Jobs + `/graft graduate` | 串行黑盒命令升级为并发 TypeScript SDK，高频可晋升原生插件 |
| **5. API / MCP 集成类** | ClawHub `requires.env`、带 `.mcp.json` 的 Claude 插件 | `ctx.credentials` 凭据托管 + 透传 DSH 原生 `mcp-client` (`toolLoading: on-demand`) | 磁盘零明文密钥；MCP 走官方懒加载不强转假 Skill |
| **6. 强交互 / 审批流类** | 依赖 `$ARGUMENTS`、多步确认或参数选择的 Skill | `ctx.userQuestions.ask({ timeoutMs })` 结构化交互卡片 + Web UI 槽位 | 替代多轮文字追问，审批带超时与文件哈希绑定 |

---

## 5. 核心子系统详细设计

### 5.1 Cordis 4.3 `SkillProvider` 与长 Skill 章节分片器

- **注册与隔离**：以 rank `250` 注册到 `ctx.skills`（低于项目 `.dsh/skills` `100` 与 `.agents/skills` `200`，高于用户目录 `400`/`500`）。每条 Skill 独立 `try/catch` 解析，单条损坏仅写诊断信息，不拖垮同源其余条目。
- **KV-Cache 保鲜**：批量安装/更新通过 150ms 防抖合并为单次 `invalidate()` / `skills/change`；所有 `quarantined`（隔离区）与归档 Skill 强制设 `{ modelInvocable: false, userInvocable: true }`（常驻目录占 0 token）。
- **抗 `8,192` 压缩截断分片器（`section-chunker.ts`）**：
  - 规范化正文 `<= 6,000` 字符：完整返回。
  - 规范化正文 `> 6,000` 字符：按 `##` / `###` 切片，首次加载仅返回**核心目标 + 章节目录（含 `sectionId` 与字符数）+ 强制前置约束**（总长硬控 `<= 4,000` 字符），引导模型按需调用 `graft_read_section({ name, sectionId })` 读取具体章节或 `references/` 文件。

### 5.2 PTC-First 规范化与有损兼容报告

规范化流水线必须**纯确定性、无时间戳、无随机 ID**，确保多次加载字节一致：

1. **内联变量展开**：`${CLAUDE_SKILL_DIR}` / `${CLAUDE_PLUGIN_ROOT}` 展开为 `<dshHome>/skill-graft/store/<sha256>/` 绝对路径；`${CLAUDE_PROJECT_DIR}` 展开为 `ctx.workingDirectory`；`${user_config.KEY}` 与未绑定 `$ARGUMENTS` 显式转为前置交互/凭据解析提示。
2. **双模工具别名映射（`ptc-adapter.ts`）**：
   - 检测当前会话 `ctx.tools` 是否处于 PTC（`run_code` 根工具）模式。
   - 仅当正文或 `allowed-tools` 命中异构工具名（`Bash`/`Read`/`Edit`/`Write`/`Grep`/`Glob`/`WebFetch`/`WebSearch`/`Task`/`TodoWrite`）时，在 `<skill_content>` 末尾追加紧凑映射尾注：PTC 模式下映射为 `await tools.bash(...)`、`await tools.str_replace_editor(...)`、`await tools.graft_run_script(...)`；原生模式下映射为对应 DSH 工具名；若 `ctx.web` 未挂载则标注网络工具降级。
3. **透明有损报告（`compatibilityReport`）**：任何被拦截、降级或忽略的字段（`hooks`、`monitors`、`bin/`、`allowed-tools`、`model`、`metadata.openclaw.install`）全部记入 `droppedFields` 与 `degradedCapabilities`，在预览、CLI 与 Web UI 中透明呈现。

### 5.3 四段式供应链安全闸门与受限脚本执行器

| 防线 | 执行时机 | 核心机制 |
| :--- | :--- | :--- |
| **1. 静态规则阻断** | 导入/更新落盘前 | 通过 `@perrylink/dsh-core/rule/runner` 扫描全目录（含 `SKILL.md` 与 `scripts/`）：**硬阻断** ZIP-slip/符号链接越界、非预期 `node_modules/` 或二进制可执行文件、raw ESC / Unicode bidi 伪装、`curl \| sh` 与 `rentry.co`/加密 ZIP 投毒特征；**高危告警**（自动进隔离区）：未声明凭据/敏感环境变量读取、动态拉取远程指令 URL、单文件 > 2 MiB 或全包 > 10 MiB |
| **2. 三级信任隔离** | 入库注册时 | `quarantined`（ClawHub/未知源/含 Warn 项默认进入：仅允许用户 `/name` 触发且禁脚本）→ `sandboxed`（确认后启用，脚本强制经 `graft_run_script`）→ `trusted`（仅自有/已审计仓） |
| **3. 哈希绑定审批** | 首次执行脚本前 | `graft_run_script` 校验真实路径严格位于 `<store>/<sha256>/scripts/` 内并计算文件 SHA-256；未审批时调用 `ctx.userQuestions.ask({ timeoutMs: 30000 })`（完整处理 `BAD_TIMEOUT` / `NO_PROVIDER` / `ASK_TIMED_OUT`）；审批绑定 `(skillName, scriptPath, fileSha256)`，上游代码任意改动即失效 |
| **4. 沙盒与凭据擦除** | 子进程运行时 | 通过 `ctx.subprocess` + `ctx.sandbox` 启动（默认工作区只读），环境变量严格采用**最小白名单**（仅 `PATH`、`LANG`、`TMPDIR`、独立临时 `HOME` 以及经 `ctx.credentials` 单次解析的已审批声明变量），彻底擦除所有 `DSH_*` 与宿主密钥 |

> **信任边界诚实声明（对齐 `dsh-plugin-guide/docs/security.md`）**：DSH 的 `ctx.sandbox` 约束工具子进程的文件系统写入（Linux `bwrap`/Landlock、macOS Seatbelt、Windows 受限令牌 + ACL），**不构成 OS 级网络防火墙**。静态扫描与沙盒可大幅降低风险，但无法在宿主进程内证明第三方脚本绝对无外联行为；含网络请求的脚本必须在审批卡片中显式高亮提示。

### 5.4 与 `skills.sh` v2 互通的锁文件与内容寻址缓存

- **存储路径**：`<dshHome>/skill-graft/store/<computedHash>/`（显式创建为 `0o700` 目录，规避 `0.4.0-rc.2` 文本文件默认 `0o644` 在多用户 Unix 主机上的暴露风险）。
- **锁文件格式（`dsh-skills-lock.json`）**：采用与 `vercel-labs/skills` v2 一致的 SHA-256 目录哈希（文本 CRLF→LF、路径 UTF-8 排序拼接），支持 `--frozen-lockfile` 与 `git.minimumAge`。

```json
{
  "version": 2,
  "skills": {
    "pdf-extract": {
      "source": "owner/repo",
      "sourceType": "github",
      "skillPath": "skills/pdf-extract",
      "commit": "40-char-git-sha",
      "computedHash": "sha256-hex-lowercase",
      "archetype": "script-automation",
      "trustTier": "sandboxed",
      "securityGrade": "pass-with-warnings",
      "approvedScripts": {
        "scripts/parse.py": "sha256-file-hex"
      },
      "credentialRefs": ["MY_API_KEY"],
      "droppedFields": ["hooks", "allowed-tools"],
      "graduatedBundle": null
    }
  }
}
```

### 5.5 第二层晋升引擎（`/graft graduate <name>`）

- **触发条件**：用户手动运行 `/graft graduate <name>`，或 `@perrylink/dsh-core/runtime/telemetry` 观测到该 Skill 近 7 日调用 `>= 20` 次 / 脚本调用 `>= 10` 次时在 Web UI 与 `/graft list` 主动提示。
- **生成流程**：
  1. 解析 `scripts/` 下 Python（`argparse`/`click`/`typer`）或 Node（`--help`/JSDoc）的 CLI 参数签名，合成严格 `additionalProperties: false` 且 `description <= 200` 字符的 `defineTool` JSON Schema 与 `output.schema`。
  2. 生成标准 `dsh.bundle` 独立工程（`package.json`、`cordis.patch.yml`、`src/index.ts`、`test/smoke.test.mjs`），默认接入 `@perrylink/dsh-core/runtime/result` 与 `isConcurrencySafe`。
  3. 审查安装后，在 `dsh-skills-lock.json` 回填 `graduatedBundle`，`GraftSkillProvider` 自动屏蔽嫁接层同名条目，避免双份重复暴露。

---

## 6. 模型工具、斜杠命令与服务接口契约

所有模型工具严格遵守：零 `additionalProperties: true`、单行 `description <= 200` 字符、配齐 `output.schema` 与 `output.render`、只读工具显式标 `isConcurrencySafe: true`。

| 入口类型 | 名称 | 权限 / 并发 | 职责 |
| :--- | :--- | :--- | :--- |
| 模型工具 | `graft_search` | 只读，`isConcurrencySafe: true` | 按关键词、来源或分型检索已嫁接与隔离区外部 Skill |
| 模型工具 | `graft_read_section` | 只读，`isConcurrencySafe: true` | 按 `sectionId` 或相对路径读取长 Skill 章节与 `references/` |
| 模型工具 | `graft_inspect` | 只读，`isConcurrencySafe: true` | 预检外部源，返回安全审计结果、分型判定与 `droppedFields` |
| 模型工具 | `graft_run_forked` | 受控隔离执行 | 在隔离 `agent.ctx` + 只读 `tools.guard` 中运行 `context: fork` 类 Skill |
| 模型工具 | `graft_run_script` | 受控执行，哈希审批 | 沙盒 + 凭据擦除 + 后台 Jobs 执行 Skill 内置 `scripts/` |
| 斜杠命令 | `/graft`（`add` / `audit` / `list` / `graduate`） | 用户显式触发 | 导入钉死版本、复核安全审计、查看状态/用量、生成原生插件脚手架 |
| Cordis 服务 | `ctx.skillGraft` | 只读快照 + 受控写方法 | 供 Web UI 与其他 PerryLink 插件查询嫁接列表、信任状态与晋升映射 |

---

## 7. 反过度设计红线与分阶段验收门槛

### 7.1 三条红线

1. **不自造第二套全局能力路由 UI**：三档目录开关交由 `dsh-capability-menu` 或用户自行配置。
2. **不向 `Session.append()` 写入自定义事件**：会话级状态统一走纯函数 `ctx.sessionProjections`。
3. **不妥协安全默认项**：未知来源与含告警 Skill 永远默认进 `quarantined`，绝不因“省事”自动开启脚本执行或放宽 `allowed-tools`。

### 7.2 分阶段交付与验收门槛

| 阶段 | 周期 | 交付范围 | 硬性验收门槛 |
| :--- | :--- | :--- | :--- |
| **v0.1 核心闭环** | 2 周 | `dsh.bundle` 骨架 + `GraftSkillProvider`（rank 250 / 单条隔离 / 同名消歧）+ `volatile()` 热配置 + GitHub/`skills.sh`/本地 `.claude` 导入 + v2 锁文件 + 长文分片 + PTC 工具映射 + Layer 1 静态扫描 | 单元测试全绿（含 ≥15 条恶意/畸形 Skill 回归用例）；`npx dsh-standards . --scope security` **0 FAIL**；DSH `0.4.0-rc.1`/`rc.2` 真机 PTC 会话实测通过 |
| **v0.2 沙盒与分型** | +2 周 | `ctx.tools.guard()` 硬拦截 + `ctx.credentials` 凭据托管 + `graft_run_script`（沙盒/凭据擦除/`ctx.userQuestions` 哈希审批/后台 Jobs）+ Cursor `.mdc` 条件注入 + ClawHub/Claude 拆包器 + Web UI 面板 | Windows + Linux 脚本审批超时/拒绝/篡改重审测试全绿；与 `dsh-capability-menu` 共存测试通过；`dsh-claude-move` 日落提示接入导流 |
| **v1.0 晋升与生态** | +2 周 | `ctx.sessionProjections` 冷恢复投影 + `graft_run_forked` 隔离子代理 + `/graft graduate` 原生 `dsh.bundle` 晋升脚手架 + `0.4.1-alpha.1` `FsWriteOptions` 实测并放宽 `engines.dsh` + 上架 `PerryLink/dsh-market` | 晋升生成的插件直接通过 `dsh-standards --scope entry` 与 PTC `run_code` 端到端调用；补齐关键 LEV 证据卡 |
