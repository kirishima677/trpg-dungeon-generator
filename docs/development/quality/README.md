# 継続的品質管理

Phase 3.5-02で導入した品質基盤の入口です。製品コード、Generator、保存Schemaを変更する工程ではありません。

1. 作業前に[AGENTS.md](../../../AGENTS.md)と[Architecture](../../architecture/README.md)、対象ADRを確認する。
2. 日常の変更は`npm run quality:fast`、PR前は`npm run quality:gate`を実行する。
3. 必要な領域だけ[個別分析](command-reference.md)を追加し、`node_modules/.cache/quality/ai-summary.json`から読む。
4. [Definition of Done](definition-of-done.md)と[文書影響](documentation-policy.md)を確認する。

| 調べたい内容 | 参照先 |
|---|---|
| 分類と品質判断 | [品質管理](quality-management.md)、[必須ゲート](quality-gates.md) |
| ローカル開発環境・AWS配備ツール | [環境セットアップ](../local-environment-setup.md) |
| 導入・版・ライセンス・外部CLI | [導入手順](tool-installation.md) |
| コマンド・出力・終了コード | [コマンド一覧](command-reference.md) |
| CI・必須チェック・実有効化 | [CI運用](ci-workflows.md) |
| 既存負債・Goldenの保護 | [Baseline](baseline-management.md) |
| 文書・参照・文章品質 | [Documentation Policy](documentation-policy.md) |
| DB・データの変更と復旧 | [Schema Evolution Policy](schema-evolution-policy.md) |
| ビルド・配布候補の作成と検証 | [Release Engineering](../release-engineering.md) |
| AWS試験環境と配布・切替 | [AWS Sandbox Deployment](../aws-sandbox-deployment.md) |
| 設計判断の変更 | [ADR運用](adr-workflow.md)、[ADR索引](../../adr/README.md) |
| 少ないコンテキストで調査 | [AI手順](ai-agent-workflow.md) |
| 他プロジェクトへ導入 | [移植ガイド](migration-guide.md) |
| 原理を学ぶ | [技術資料](concepts/README.md) |
| 実測と制約 | [Phase 3.5-02結果](../../audits/phase-3.5/quality-02/README.md) |
| 継続運用と残存リスク | [Phase 4への引継ぎ](../../audits/phase-3.5/tooling-rationalization-closure/phase-4-handover.md) |

<!-- code-ref: scripts/quality/core.mjs#evaluateGate -->

Phase 3.5-05では既存のcomplexity結果へ[補助集計と比較](command-reference.md#複雑度の補助集計と比較)を追加した。[分析Skill](../../../.agents/skills/complexity-change-analysis/SKILL.md)は、通常比較・原因分析・独立評価を必要な深さで使う。単なる数値上昇を新規必須gateへ変更せず、意味的な説明と残存リスクを分けて報告する。
