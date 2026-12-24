# テスト構造と品質の読み方

対象: 現行実装。過去の件数・時間は`211d221`（2026-11-30）の監査値。品質運用はPhase 3.5-02で追記。改善は[監査計画](../audits/phase-3.5/refactoring-roadmap.md)へ分離しています。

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
| 順序と独立検証の固定 | `domainRefactorCharacterization`。変更前の20 preflight/30 Validator入力を2テストで比較。全出力hash・診断順・参照・最初のError・全Work trace・中断・サイズ境界。期待値の自動更新なし |
| Random | `randomSource`, `randomSampling`, `randomDice`, `randomIntegration`。固定vector、統計、拒否抽選、状態・ストリーム |
| Composition / Graph | `roomCompositionProperties`, `roomCompositionValidation`, `dungeonGraphOracle`。小規模oracle、連結、次数、候補容量 |
| Placement / Routing | `roomPlacementOracle`, `roomPlacementConnectors`, `corridorGenerationOracle`, `integratedRouting`。独立セル/障害物/接続/mask不変条件 |
| Faction / Encounter | `factionGenerationOracle`, `encounterGenerationOracle`, `encounterGenerationValidation`。役割、所属、Origin、制御、数量、予算停止 |
| Scenario | `scenarioComposition`, `scenarioValidation`, `scenarioOracle`, `scenarioPrivacy`。条件・参照・到達性・公開Markdown |
| Assembly / Apply | `integratedAssembly`, `integratedPersistence`, `integratedControl`, `integratedRetryRegression`。意味変換、保存原子性、retry/Work |
| UI | 管理画面のJSDOMテスト、`generationWorkspaceUi`, `generationWorkspaceStore`。フォーム、遅延結果、保存再試行、StrictMode |
| Worker | `generationWorker`は実worker_threadsと型付き転送。Fake Workerは異常応答やlistener解放用で別に検証 |
| 情報分離 | `integratedPrivacy`, `entityPublishing`, `scenarioPrivacy`, 出版/ZIP関連テスト。非公開sentinel、件数・開口・属性等 |
| 保存競合 | `dungeonConcurrency`、`dungeonMigration`、`editingSession`、`dungeonSaveUi`、`e2e/persistence.spec.ts`。二つのDB接続、Atomic CAS、旧writer隔離、Store追加編集、実popupとdebounce |
| 永続化・移行 | `generationPersistence`, `integratedPersistence`等。fake-indexeddbでtransactionと互換性を検証。実IndexedDBの保存・再読込はE2Eも実施 |
| Release成果物 | `releaseEngineering`。ZIPの再現性・配信file/Manifestのhash・上書き拒否・改変検知。[Release Engineering](../development/release-engineering.md) |
| AWS配備 | deployAws、deploy:test。対象・承認・SSM引数、Installerの検証・切替・異常時の保持。実AWSは別検証。[AWS Sandbox Deployment](../development/aws-sandbox-deployment.md) |
| Bundle / 架構 | `architecture`, `windowLoading`。runtime cycle、Domain境界、Worker依存、画面lazy分割 |
| 本番E2E | `e2e/generation.spec.ts`。実出力Worker、直接実行とのPlan/Report一致、Player出力、保存別窓・reload、1〜200部屋Preview |

テスト拡張子は`.test.ts`です。全自動テストはテスト件数だけでなく、独立なoracle・反例・停止条件を持つことを評価します。ランダム化された有限多数の固定Seed検査は有用ですが、任意の全入力への証明ではありません。Fixtureの生成時にProduction実装を使うものと、期待値を別に計算するoracleを区別します。

Nodeはテストファイル間を既定の並列で実行します。遅いテストには固定100 Seedを走査するOracle群があり、単純な1ファイル所要時間の和が全体時間にはなりません。テスト時間は[baseline](../../reports/audit/baseline-manifest.json)、上位は[test-results](../../reports/audit/test-results.json)へ記録しました。

Phase 3.5-02では`analyze:coverage`で、元TS/TSXをIstanbulでinstrumentしてから実行用へ変換します。337 Sourceを空counterで初期化し、未実行Sourceを含め、同一pathをmergeします。前工程のNative重複URLやc8/tsxのhelper分母は正式率へ採用しません。[Coverageの定義と制約](../development/quality/concepts/coverage.md)を参照してください。E2Eは無条件mergeしません。

`quality:gate`とGitHub Actionsで型・Lint・依存・Unit/Integration/E2E・互換性・105 Golden・公開分離・Build・文書を確認します。全TS scopeの既存診断は個別Baselineに限定し、新しい診断を検出します。既存期待値は変更しません。[Quality Gate](../development/quality/quality-gates.md)と[CI設定の実有効化](../development/quality/ci-workflows.md)は別に確認します。

コード: [package.json](../../package.json)、[playwright config](../../playwright.config.ts)、[fixtures](../../tests/fixtures)、[現行gate runner](../../scripts/quality/run.mjs)、[独立oracle例](../../tests/corridorGenerationOracle.test.ts)。初期baselineは[固定Refの履歴再現](../audits/phase-3.5/tooling-retirement-h1/history.md)を参照してください。

関連: [Architecture索引](README.md) / [制約](../audits/phase-3.5/limitations.md)。

Phase 3.5-05はapplicationRefactorCharacterizationの2テストでRepository10/Application6ケースを変更前へ比較する。applicationOwnershipの1テストは隔離したreadonly正負fixtureをcompileし、許可されたReader/Writerと6つの禁止Mutationを確認する。Fixtureの意図的な型エラーは通常の全体型/Lint対象へ混入させない。Quality Unitはcomplexity.test.mjsの8ケースも実行し、分位境界・基礎値・scope分離・取得不能・座標衝突を確認する。ケース数とテスト数を混同しない。
