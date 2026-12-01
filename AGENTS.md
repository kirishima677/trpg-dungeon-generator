# 開発規則

React/TypeScript/Viteのダンジョン制作・生成・出版ツールです。現行コードを一次情報とし、[Architecture](docs/architecture/README.md)、[Module Catalog](docs/architecture/module-catalog.md)、[Change Guide](docs/architecture/change-guide.md)、[ADR](docs/adr/README.md)、[品質管理](docs/development/quality/README.md)から対象領域だけを読んでください。

## 作業の開始

- Gitの状態・commit、仕様、変更対象Module、関連資料/ADR、代表テスト、既存Findingを確認する。
- 他者の変更を上書きしない。既存の適切なcheckoutを優先する。
- 古いレポートはcommit・Tool版・設定・対象変更を確認し、必要な個別分析だけ再実行する。
- 関数/Module分割、所有権・順序変更、指標悪化は[Complexity Change Analysis](.agents/skills/complexity-change-analysis/SKILL.md)を参照し、通常比較→原因分析→独立評価の必要な深さだけ実施する。軽微な変更へ全量監査を要求しない。

## 不変条件

- 乱数stream、候補順、Work、Retry、Recipe/Document互換性、確定通路、Snapshotを維持する。
- Generator/Validator/OracleとGM/Playerの独立性、Repository transaction、Worker/Applyの分離を保つ。
- 意味を変える場合は純粋refactorと呼ばず、明示仕様・必要なADR・新旧比較を用意する。

## 検証と報告

- 日常の変更は`npm run quality:fast`、PR前は`npm run quality:gate`。個別分析は[一覧](docs/development/quality/command-reference.md)。
- Toolの未実行・設定エラー・未評価・限界を成功や0件に置換しない。実際のコマンド/結果を報告する。
- 機械判定は専用Toolを優先し、AIは意味・原因・独立性・優先順位を評価する。
- テスト削除、全体Rule無効化、無断のignore、全directory除外、失敗を隠す終了コードを追加しない。
- 既存の品質/Golden Baselineを失敗隠しで更新しない。更新には明示理由・新旧差・人間の確認を要する。初回取得と更新を区別する。

## 文書と設計判断

- コードで資料が不正確になる場合は同じPRで更新する。[Documentation Policy](docs/development/quality/documentation-policy.md)に従いUpdated / 理由付きNot Applicable / 明示承認・Issue付きDeferredを報告する。
- 重要な技術・境界・契約・Schema・決定性・品質gate・負債受容の変更はADRを作成/再評価する。軽微な全変更にADRを要求しない。
- Acceptedの判断変更は新ADRとSupersedesで追跡する。過去の採用理由を創作せず、RetrospectiveとUnknownの日付を区別する。
- `npm run docs:check`を実行し、構文だけでなく意味の整合も確認する。
- [Definition of Done](docs/development/quality/definition-of-done.md)に従い、変更・理由・検証・文書/ADR・残課題・製品差分を完了報告する。

## Gitと成果物

- ブランチは原則`codex/`。コミットとpush、PR作成、マージは利用者の依頼範囲に従う。
- 解析cache、Coverage HTML、CodeQL DB、巨大Raw/Bundle HTMLをGitへ追加しない。小さい基準/manifestと必要な文書を保存する。
- Microsoft Office依存のドキュメントは明示指示なしに作成しない。優先順位はMarkdown、HTML、プレーンテキスト。
