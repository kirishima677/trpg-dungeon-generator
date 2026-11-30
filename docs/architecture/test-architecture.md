# テスト構造と品質の読み方

対象: 現行実装。調査基準: `211d221`（2026-11-30）。改善は[監査計画](../audits/phase-3.5/refactoring-roadmap.md)へ分離しています。

`package.json`の`test`はtsxとNode test runnerで`tests/*.test.ts`を実行します。Unit/Integration/Oracleを同じコマンドで実行し、専用のunit/integration scriptはありません。E2EはPlaywrightの別コマンドです。ソース上の宣言数とparameterized testの実行件数を混同しません。基準時点はNodeテスト1,287件、E2E4件。集計の再実行値は[実行結果](../../reports/audit/test-results.json)を優先します。

```mermaid
flowchart TD
  Model["Domain unit and boundary tests"] --> Oracle["Independent oracle / exhaustive small cases"]
  Oracle --> Integrated["Integrated plans / persistence / privacy"]
  Integrated --> Worker["Real Node Worker and stub lifecycle tests"]
  Worker --> Browser["Production build / real browser Worker E2E"]
  Golden["Fixed recipes / normalized hashes"] --> Integrated
  Fixture["Controlled fixtures / independent reference models"] --> Oracle
```

| 対象 | 代表テスト・検証能力 |
|---|---|
| Random | `randomSource`, `randomSampling`, `randomDice`, `randomIntegration`。固定vector、統計、拒否抽選、状態・ストリーム |
| Composition / Graph | `roomCompositionProperties`, `roomCompositionValidation`, `dungeonGraphOracle`。小規模oracle、連結、次数、候補容量 |
| Placement / Routing | `roomPlacementOracle`, `roomPlacementConnectors`, `corridorGenerationOracle`, `integratedRouting`。独立セル/障害物/接続/mask不変条件 |
| Faction / Encounter | `factionGenerationOracle`, `encounterGenerationOracle`, `encounterGenerationValidation`。役割、所属、Origin、制御、数量、予算停止 |
| Scenario | `scenarioComposition`, `scenarioValidation`, `scenarioOracle`, `scenarioPrivacy`。条件・参照・到達性・公開Markdown |
| Assembly / Apply | `integratedAssembly`, `integratedPersistence`, `integratedControl`, `integratedRetryRegression`。意味変換、保存原子性、retry/Work |
| UI | 管理画面のJSDOMテスト、`generationWorkspaceUi`, `generationWorkspaceStore`。フォーム、遅延結果、保存再試行、StrictMode |
| Worker | `generationWorker`は実worker_threadsと型付き転送。Fake Workerは異常応答やlistener解放用で別に検証 |
| 情報分離 | `integratedPrivacy`, `entityPublishing`, `scenarioPrivacy`, 出版/ZIP関連テスト。非公開sentinel、件数・開口・属性等 |
| 永続化・移行 | `generationPersistence`, `integratedPersistence`等。fake-indexeddbでtransactionと互換性を検証。実IndexedDBの保存・再読込はE2Eも実施 |
| Bundle / 架構 | `architecture`, `windowLoading`。runtime cycle、Domain境界、Worker依存、画面lazy分割 |
| 本番E2E | `e2e/generation.spec.ts`。実出力Worker、直接実行とのPlan/Report一致、Player出力、保存別窓・reload、1〜200部屋Preview |

テスト拡張子は`.test.ts`です。全自動テストはテスト件数だけでなく、独立なoracle・反例・停止条件を持つことを評価します。ランダム化された有限多数の固定Seed検査は有用ですが、任意の全入力への証明ではありません。Fixtureの生成時にProduction実装を使うものと、期待値を別に計算するoracleを区別します。

Nodeはテストファイル間を既定の並列で実行します。遅いテストには固定100 Seedを走査するOracle群があり、単純な1ファイル所要時間の和が全体時間にはなりません。テスト時間は[baseline](../../reports/audit/baseline-manifest.json)、上位は[test-results](../../reports/audit/test-results.json)へ記録しました。

既存にCoverage専用scriptはありません。Native Node coverageを監査で実行したところ、tsx/Workerのmodule URLが同じsource pathへ重複して集約されました。**そのままの分母を使ったBranch Coverageは採用しません。** authored sourceのStatement/Branch/Function/Line coverageは未確定(null)とし、raw計測と欠測ファイルを[coverage](../../reports/audit/coverage.json)へ保存しています。Nodeの対象にE2Eのブラウザ実行は含みません。

基準時点にリポジトリ管理のCI workflowはありません。`tsc -b`の対象はsrcとvite configで、tests/scripts/e2eを網羅しません。監査ツール用のテスト追加は許容範囲ですが、既存テストの期待値や除外を今回変更していません。

コード: [package.json](../../package.json)、[playwright config](../../playwright.config.ts)、[fixtures](../../tests/fixtures)、[baseline runner](../../scripts/audit/baseline.ts)、[独立oracle例](../../tests/corridorGenerationOracle.test.ts)。

関連: [Architecture索引](README.md) / [制約](../audits/phase-3.5/limitations.md)。
