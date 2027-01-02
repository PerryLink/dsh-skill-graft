# dsh-skill-graft 3-Shot 实拍分镜与无头实拍方案

> 本文档为内部实拍分镜脚本（已在 `package.json#files` 中通过 `!docs/SCREENSHOT-STORYBOARD.md` 排除发包）。在真实 `1440×900` PNG 落地并通过脱敏复检前，严禁在 11 语 `README*.md` 中写入不存在的图片路径。

## 一、3-Shot 分镜矩阵（1440×900，统一深色或浅色主题）

| 镜头编号 | 目标文件名 | 画面主题 | 真实 UI / 实测要素（零虚构） | 脱敏检查要点 |
| :--- | :--- | :--- | :--- | :--- |
| **Shot 01（全宽首图）** | `docs/assets/shot01-graft-audit-admit.png` | `/graft add local:<demo>` 供应链静态审计与分片入库 | 在 DSH 聊天界面展示导入合成 `SKILL.md` / `.mdc` 技能的 Layer 1（`SEC-001`–`SEC-011`）审计通过回显、内容寻址 `sha256` 快照与超过 6,000 字符自动分片摘要 | 使用合成示例目录 `C:\dshcap\dsh-skill-graft\demo-skill\`，隐藏本机用户名与真实项目路径 |
| **Shot 02（左栏对比）** | `docs/assets/shot02-script-toctou-guard.png` | `graft_run_script` SHA-256 审批卡片与 `disallowed-tools` 护栏 | 展示脚本首次执行触发的 SHA-256 审批卡片、TOCTOU 二次校验通过提示及 `ctx.tools.guard()` 会话级单调护栏状态 | 仅展示合成只读示例脚本与哈希前缀，不暴露任何真实凭据或 `DSH_*` 环境变量 |
| **Shot 03（右栏毕业）** | `docs/assets/shot03-search-and-graduate.png` | `graft_search` / `/graft info` 遥测详情与 `/graft graduate` 原生毕业 | 展示 BM25 检索已嫁接技能、`/graft info <name>` 7 天调用遥测，以及执行 `/graft graduate` 生成原生 `dsh.bundle` 目录的回显 | 输出路径统一脱敏为合成工作区相对路径 |

## 二、无头 Playwright 隔离实拍方案（遵循 `C:\dshcap\` 规范）

1. **隔离目录**：在 `C:\dshcap\dsh-skill-graft\` 下创建独立临时 `DSH_HOME`、测试 profile 与合成 `SKILL.md`（含一段超长章节与一条无害回显示例脚本），严禁触碰用户真实 `~/.dsh`。
2. **启动与视口**：以 `1440×900`、`deviceScaleFactor: 1` 启动无头 Chromium，连接本地隔离 DSH Web UI 依次触发：
   - 场景 1：执行 `/graft add local:<demo>` 与 `/graft list`，截取审计入库卡片为 `shot01-graft-audit-admit.png`；
   - 场景 2：触发一次 `graft_run_script` 审批并激活含 `disallowed-tools` 的技能，截取审批与护栏视图为 `shot02-script-toctou-guard.png`；
   - 场景 3：调用 `graft_search`、`/graft info <name>` 与 `/graft graduate <name> <outDir>`，截取检索与毕业输出为 `shot03-search-and-graduate.png`。
3. **落盘与嵌入**：人工复检 3 张 PNG 脱敏合规后复制到 `docs/assets/`，在 `package.json#files` 中补充 `"docs/assets/*.png"`，再按 11 语规范嵌入全部 11 份 `README*.md` 第 11 行 `</div>` 之后。
