# 外部技能安全嫁接（dsh-skill-graft）

把外部 Agent Skills（`SKILL.md`、`skills.sh`、ClawHub、Claude Code、Cursor `.mdc`）安全嫁接到 DeepSeek Harness 0.4.x：供应链静态审计、超长防截断分片、SHA-256 + TOCTOU 脚本审批与原生毕业。

## 信任与资源边界

| 维度 | 当前规格 |
| :--- | :--- |
| 运行时依赖 | 零第三方运行时依赖，纯主机端 ESM 插件 |
| 供应链闸门 | 入库前运行 `SEC-001`–`SEC-011` 拦截路径穿越、符号链接越界、隐藏字符与管道下载执行 |
| 脚本执行隔离 | `graft_run_script` 首次运行弹出 SHA-256 审批，执行前二次复核哈希（防 TOCTOU）并擦除 `DSH_*` 敏感环境变量 |
| 高权限透明说明 | 声明 7 项能力仅用于按需拉取远程技能仓库、写入 `~/.dsh/skill-graft/` 内容寻址库（`0o700`）及受审批脚本执行；零项目目录污染 |
| 内置技能保护 | `GraftSkillProvider`（rank 250）不覆盖宿主内置技能，同名自动消歧为 `graft-<source>-<name>` |

![dsh-skill-graft 架构流程](docs/assets/dsh-skill-graft-flow-v5-light.svg)

## 为什么不直接把外部 `SKILL.md` 塞进提示词

- **已验证大规模兼容性**：在独立沙盒中完成 311 个去重外部仓库自动化审计与端到端检索验证，278 个仓库兼容通过（89.4%），累计安全入库 18,354+ 个单体 Skill。
- **防截断分片与 KV Cache 友好**：正文超过 6,000 字符自动分片，按需通过 `graft_search` / `graft_read_section` 检索；`.mdc` 规则拆分双层 KV Cache 槽位（`order: 130` / `260`）。
- **单调护栏与原生毕业**：激活含 `disallowed-tools` 的技能自动启用会话级 `ctx.tools.guard()`；高频技能可通过 `/graft graduate <name> <outDir>` 编译为原生 `dsh.bundle`。

## 快速安装

### 方式一：DSH 官方市场（推荐）

在 DeepSeek Harness 打开 **Discover（插件市场）**，搜索 `dsh-skill-graft` 或 `外部技能安全嫁接`，点击 **Install** 并按提示重启 profile 生效。

### 方式二：CLI 命令安装

```bash
dsh plugin --profile web add dsh-skill-graft
```

安装后在会话中运行 `/graft add local:<技能目录>` 审计导入本地 `SKILL.md` / `.mdc`，或运行 `/graft list` 与 `/graft info <name>` 查看审计、分片与遥测详情。

## 常用配置项

| 配置键 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `dshHome` | `$DSH_HOME` 或 `~/.dsh` | 内容寻址仓库与默认锁文件根目录 |
| `lockfilePath` | `<dshHome>/skill-graft/dsh-skills-lock.json` | 锁文件路径（`0o600`）；设为 `false` 禁用持久化 |
| `autoHydrate` | `true` | 冷重启时自动恢复所有已嫁接技能与信任等级 |
| `volatileConfig.catalogBudgetChars` | `8000` | 技能目录索引字符预算上限 |
| `volatileConfig.defaultTimeoutMs` | `30000` | 远程拉取与脚本审批超时时间（毫秒） |

## 安全与隐私边界

- **入库前静态供应链闸门**：所有外部 `SKILL.md` / `.mdc` / 插件包入库前均经 `SEC-001`–`SEC-011` 硬拦截路径穿越、符号链接越界、隐藏字符及管道下载执行。
- **脚本 SHA-256 审批与 TOCTOU 二次复核**：`graft_run_script` 首次运行需用户显式审批哈希，执行前二次校验内容寻址快照哈希并擦除 `DSH_*` 等宿主敏感环境变量。
- **权限最小化与零项目污染**：内容寻址库与锁文件独立存于 `~/.dsh/skill-graft/`（`0o700` / `0o600`），网络出站仅在用户主动调用远程 `/graft add` 时触发，且不覆盖宿主内置技能。
