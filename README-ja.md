<div align="center">

# dsh-skill-graft

**外部 Agent Skill エコシステムを DeepSeek Harness へ安全に接ぎ木するネイティブランタイム**

`v0.5.2` · `DSH ^0.4.1-alpha.1` · `Node ^24.22.3 || >=26.13.1` · `Zero Runtime Deps` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · **日本語** · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> 互換性：DSH `^0.4.1-alpha.1`（PTC `run_code` デフォルトモード・Cordis 4.3 対応）· Node `^24.22.3 || >=26.13.1` · Apache-2.0 · Cordis ID `perrylink-skill-graft` · 検証済み `dsh-v0.4.1-alpha.1`（2026-12-30）
<!-- /automd:compat -->

## 課題と位置づけ

外部の `SKILL.md`、`skills.sh`、ClawHub、Claude Code プラグイン、Cursor `.mdc` をそのままプロンプトへ取り込むと、サプライチェーン汚染、コンテキスト途切れ、同名スキル衝突、無制限スクリプト実行のリスクが生じます。`dsh-skill-graft`（Cordis ID `perrylink-skill-graft`）は DSH `0.4.x` 向け**ゼロ依存ホストサイドプラグイン**として、**静的監査取り込み、PTC 適応、長文チャンク分割、セッション単調ガード、ネイティブ卒業**を一貫して提供します。

- **プロジェクト汚染ゼロ＆再起動自動復元**：ロックファイルは `~/.dsh/skill-graft/dsh-skills-lock.json`（`0o600`）、スナップショットは `~/.dsh/skill-graft/store/<sha256>/`（`0o700`）へ保存され、再起動時に自動復元します。
- **Layer 1 サプライチェーン関門＆TOCTOU 再検証**：`SEC-001`–`SEC-011` でパストラバーサル、シンボリックリンク逸脱、隠し文字、パイプ実行を遮断。スクリプト実行時は SHA-256 承認と実行直前のハッシュ再検証（`TOCTOU_HASH_MISMATCH`）および `DSH_*` 環境変数消去を行います。
- **組み込みスキルを上書きしない**：`GraftSkillProvider`（rank `250`）は組み込みより低優先で、衝突時は `graft-<source>-<name>` へ自動リネームします。

## アーキテクチャとデータフロー

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-skill-graft-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-skill-graft-flow-v5-light.svg">
  <img alt="dsh-skill-graft アーキテクチャフロー" src="docs/assets/dsh-skill-graft-flow-v5-light.svg" width="100%">
</picture>

1. **監査と取り込み（Audit & Admit）**：`/graft add <spec>` が `local:`、`github:`、`skills.sh:`、`/.well-known/skills/`、`clawhub:`、Cursor `.mdc` を Layer 1 静的検査経由で v2 SHA-256 ストアとアトミックロックファイルへ登録。
2. **正規化と分割ルーティング（Normalize & Route）**：`6,000` 文字超の本文を自動チャンク化し PTC `run_code` へ適応。`.mdc` は 2 層 KV-Cache スロット（`order: 130` / `260`）と `order: 265` `<active_grafted_skills>` 圧縮耐性アンカーに配置。
3. **保護実行（Guard & Run）**：`disallowed-tools` 付きスキル起動時にセッション単位の `ctx.tools.guard()` を有効化。`graft_run_script` は SHA-256 承認＋TOCTOU 再検証＋最小環境変数で実行し、`context: fork` は読み取り専用 `graft_run_forked` サブエージェントへ隔離。
4. **テレメトリとネイティブ卒業（Telemetry & Graduate）**：7 日間の利用統計を `telemetry.json` に保存し、閾値到達後は `/graft graduate <name> <outDir>` で実行可能な `dsh.bundle` へ変換。

<!-- automd:compatible-skills -->
> 独立サンドボックスで **311 の重複排除済み外部リポジトリ** を自動監査・検索検証：**278 リポジトリが互換通過（89.4%）**、**18,354+ 個の単体 Skill** を安全に取り込み済み。一覧は [docs/COMPATIBLE_SKILLS.md](docs/COMPATIBLE_SKILLS.md)。
<!-- /automd:compatible-skills -->

## クイックスタート

### 1. プラグインをインストール

```bash
dsh plugin --profile web add dsh-skill-graft
```

### 2. マウント確認

```powershell
dsh --profile web --dump-config | Select-String -Pattern 'id: perrylink-skill-graft' -Context 0,3
```

### 3. 最初の動作確認

セッションで次のように入力します：
> `/graft add local:<スキルディレクトリ>` でローカルの `SKILL.md` / `.mdc` を監査・取り込みし、`/graft info <name>` で分割やテレメトリを確認するか、`graft_search` で検索してみてください。

アンインストール：`dsh plugin --profile web remove dsh-skill-graft`。

## 主な機能とセキュリティ境界

| 入口種別 | 名称 | セキュリティ機構と用途 |
| :--- | :--- | :--- |
| スラッシュコマンド | `/graft add \| list \| info \| update` | マルチソース検出＆安全展開（Claude の `hooks`/`bin` 除外、ClawHub の `install` 剥離＋隔離） |
| スラッシュコマンド | `/graft audit \| trust \| deactivate \| remove \| gc \| graduate` | Layer 1 監査、信頼レベル切替、`tools.guard` 解除、孤立スナップショット GC、ネイティブ `dsh.bundle` 卒業 |
| エージェントツール | `graft_search` / `graft_read_section` / `graft_inspect` | ゼロ依存 CJK+EN BM25 検索（隔離除外）、トラバーサル防御付きセクション読込（`recoveryHint` 付）、ローカル監査 |
| エージェントツール | `graft_run_script` / `graft_run_forked` | SHA-256 承認＋実行前 TOCTOU 再検証＋`DSH_*` 消去；`context: fork` 読み取り専用サブエージェント隔離 |

詳細設計と脅威モデルは [ARCHITECTURE.md](ARCHITECTURE.md)・[SECURITY.md](SECURITY.md) を参照してください。

## 設定

| キー | デフォルト | 説明 |
| :--- | :--- | :--- |
| `dshHome` | `$DSH_HOME` または `~/.dsh` | コンテンツアドレスストアと既定ロックファイルのルートディレクトリ |
| `lockfilePath` | `<dshHome>/skill-graft/dsh-skills-lock.json` | カスタムロックファイルパス；`null` / `false` でディスク永続化を無効化 |
| `telemetryPath` | `<dirname(lockfilePath)>/telemetry.json` | 7 日間テレメトリ保存パス；`null` / `false` でメモリ内のみ |
| `storeRoot` | `<dshHome>/skill-graft/store` | コンテンツアドレススナップショット格納先（`0o700` 自動作成） |
| `autoHydrate` | `true` | 起動時にロックファイルからスキルと信頼レベルを自動復元 |
| `projectionStateSchema` | `undefined` | 任意の Zod schema；指定時に `ctx.sessionProjections` へ永続フォルダを登録 |
| `volatileConfig.defaultTimeoutMs` | `30000` | リモート取得とスクリプト承認の既定タイムアウト（ミリ秒） |
| `volatileConfig.catalogBudgetChars` | `8000` | スキルカタログ索引の文字数予算 |
| `volatileConfig.graduationCallThreshold7d` | `20` | 7 日間呼び出し回数によるネイティブ卒業推奨閾値 |
| `volatileConfig.graduationScriptThreshold7d` | `10` | 7 日間スクリプト実行回数によるネイティブ卒業推奨閾値 |

型定義の詳細は [types.d.ts](types.d.ts) を参照してください。

## 開発とライセンス

```bash
# ユニットテストと 11 言語 README 同期検証を実行
npm run check

# E2E スモークテストのみ実行
npm run test:e2e
```

- **動作要件**：Node `^24.22.3 || >=26.13.1`、DSH `^0.4.1-alpha.1`
- **宣言権限**：`fs:read`、`fs:write`、`subprocess`、`network:egress`、`credentials:read`、`system-prompt:write`、`tools:register`
- **ライセンス**：[Apache-2.0](LICENSE)
