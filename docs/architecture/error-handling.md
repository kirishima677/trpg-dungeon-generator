# 失敗結果と例外の扱い

対象: 現行TRPG Dungeon Editor。調査基準: `211d221`（2026-11-30）。以下はAs-Isです。改善案は[監査Finding](../audits/phase-3.5/findings.md)へ分離します。

| 境界 | 型・経路 | 回復と意味 |
|---|---|---|
| Domain入力 | Normalizer/Factoryの例外、`GenerationInputError` | 不正型・参照・版を入力診断へ変換 |
| Generator | `status`付きResult / `GenerationDiagnostic` | invalid-input、proven-impossible、search-exhausted、budget-exceeded、cancelledを区別。有限探索失敗を不存在と呼ばない |
| 検証 | Stage Validatorと`validateIntegratedDungeonPlan` | 不変条件の不一致を拒否。独立検証を削除して成功率を上げない |
| Orchestrator | `IntegratedStop`→Report | 再試行可能な原因だけ上流へ戻す。invalid-input/cancelled/validation-failedは再試行しない |
| Worker | `GenerationWorkerError` | 起動不可/timeout、load/runtime、clone、protocol/result不正をDomain failureと区別。terminateして再実行可能 |
| Apply | `ApplyGenerationResult` | save-failed、conflict、cancelled、invalid-candidate。候補を維持。commit済み保存をcancelledへ戻さない |
| Library Repository | CAS不一致の例外 | 別窓の更新・削除を通知。編集中Draftを保持し再確認 |
| Document保存 | `DungeonPersistenceError` / 編集セッション | conflictとnot-foundを区別。storage例外は別。未保存編集を保持し、確認付き再読込／別IDコピー／Exportで復旧 |
| Import | `parseDungeonJson` / `parseRecipeJson` / library parser | サイズ・重複key・版・参照を拒否し、既存Documentへ部分適用しない |
| UI | `WindowLoadBoundary`, local error, ReportPanel | ロード失敗は再読み込み、生成失敗は診断と設定確認、保存失敗は再保存を案内 |

診断はcode/severity/category/stage/state/contextを持ち、文言の部分一致だけで制御しない設計です。過去の探索失敗の警告は最終Documentの不正と同一ではありません。上位UIではWork消費率と生成完了率も分離しています。例外をすべて握り潰してsuccessへ変換することは推奨しません。観測callbackが生成の決定性を壊さないように隔離するcatchは目的が異なります。

コード: [errors](../../src/model/generation/errors.ts)、[integrated runtime](../../src/model/generation/integrated/runtime.ts)、[generationService](../../src/application/generation/generationService.ts)、[Worker client](../../src/generation/worker/client.ts)、[WindowLoader](../../src/components/WindowLoader.tsx)。検証: [integratedControl](../../tests/integratedControl.test.ts)、[generationWorker](../../tests/generationWorker.test.ts)、[generationWorkspaceStore](../../tests/generationWorkspaceStore.test.ts)。

関連: [全体索引](README.md) / [変更ガイド](change-guide.md)。制約: 将来のサーバー、Tauri、プラグインは実装済みとして扱いません。
