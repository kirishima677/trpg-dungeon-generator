# 継続的品質管理

Phase 3.5-02で導入した品質基盤の入口です。製品コード、Generator、保存Schemaを変更する工程ではありません。

1. 作業前に[AGENTS.md](../../../AGENTS.md)と[Architecture](../../architecture/README.md)、対象ADRを確認する。
2. 日常の変更は`npm run quality:fast`、PR前は`npm run quality:gate`を実行する。
3. 必要な領域だけ[個別分析](command-reference.md)を追加し、`node_modules/.cache/quality/ai-summary.json`から読む。
4. [Definition of Done](definition-of-done.md)と[文書影響](documentation-policy.md)を確認する。

| 調べたい内容 | 参照先 |
|---|---|
| 分類と品質判断 | [品質管理](quality-management.md)、[必須ゲート](quality-gates.md) |
| 導入・版・ライセンス・外部CLI | [導入手順](tool-installation.md) |
| コマンド・出力・終了コード | [コマンド一覧](command-reference.md) |
| CI・必須チェック・実有効化 | [CI運用](ci-workflows.md) |
| 既存負債・Goldenの保護 | [Baseline](baseline-management.md) |
| 文書・参照・文章品質 | [Documentation Policy](documentation-policy.md) |
| 設計判断の変更 | [ADR運用](adr-workflow.md)、[ADR索引](../../adr/README.md) |
| 少ないコンテキストで調査 | [AI手順](ai-agent-workflow.md) |
| 他プロジェクトへ導入 | [移植ガイド](migration-guide.md) |
| 原理を学ぶ | [技術資料](concepts/README.md) |
| 実測と制約 | [Phase 3.5-02結果](../../audits/phase-3.5/quality-02/README.md) |

<!-- code-ref: scripts/quality/core.mjs#evaluateGate -->
