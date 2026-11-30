# Architecture Index

対象: 現行実装。調査基準: `211d221`（2026-11-30）。改善は[監査計画](../audits/phase-3.5/refactoring-roadmap.md)へ分離しています。

初めて読む場合は[システム概要](system-overview.md)から始めます。資料は現行コードを説明し、望ましい将来設計は[Findingと後続計画](../audits/phase-3.5/README.md)へ分けています。

| 知りたいこと | 読む資料 |
|---|---|
| システム全体・実行環境・画面 | [全体像とレイヤー図](system-overview.md) |
| ディレクトリの役割・Public API・利用元 | [Module CatalogとDirectory Guide](module-catalog.md) |
| Definition/Instance/Snapshot/Plan | [Domain Model](domain-model.md)、[データのLifecycle](data-lifecycle.md) |
| セル・回転・接続・共有通路 | [Geometry](geometry-architecture.md) |
| 生成アルゴリズム | [Generation索引](generation/README.md)、[各アルゴリズム](generation/algorithms.md) |
| 生成の呼出し・Replay・再試行 | [全体Sequence](generation/generation-overview.md)、[Retry/Budget](generation/retry-and-budget.md) |
| Repository・IndexedDB・Markdown | [Application/Persistence](application-persistence.md)、[Document競合契約](document-persistence.md) |
| UI・Zustand・Worker | [React/State/Worker](react-state-worker.md) |
| GM/Player・Import・公開 | [Publication/Security](publication-security.md) |
| テスト・Coverage・CI | [Test Architecture](test-architecture.md) |
| 例外・通常失敗・回復 | [Error Handling](error-handling.md) |
| 追加開発・変更するファイル・読解順 | [Change GuideとImpact Map](change-guide.md) |
| 規模・依存・性能・改善候補 | [監査索引](../audits/phase-3.5/README.md) |

実際の完全なimport graph、型/関数索引、規模、結合度は[reports/audit](../../reports/audit)です。巨大な完全graphを一枚へ詰め込まず、概要図と機械可読な辺集合を併用します。相対リンクは検証ツールで確認します。

各Generatorの既存詳細ガイドを再利用しており、同じAPI説明を別資料へ全面コピーしていません。今回追加した資料と既存資料の対応はGeneration索引と監査の完了条件対応表を参照してください。

関連: [Architecture索引](README.md) / [制約](../audits/phase-3.5/limitations.md)。

品質の継続運用は[Quality Guide](../development/quality/README.md)、設計判断は[ADR](../adr/README.md)、改訂された工程は[Phase 3.5計画](../development/quality/phase-3.5-roadmap.md)を参照してください。
