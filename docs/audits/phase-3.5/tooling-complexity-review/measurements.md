# 定量比較・複雑性の所在

## 測定定義と母集団

標準のTooling Scopeは `src/`、`tests/`、`e2e/` 以外の対象JS/TS。 `scripts/quality/*.test.mjs` は設備テストとして入る。設定の実行JS/TS、BenchmarkとSmoke、歴史再現用Scriptも含む。Markdown、YAML、JSON、Python、生成資料、品質設備の隔離fixtureは関数測定外。Function数はESLintが報告した単位で、callbackや初期化のcode pathを含む。

LOCの旧 `Development Tool + Benchmark` 19→56ファイルとTooling解析の21→61入力は母集団が異なる。最終では、旧分類に4件の対象外（2つのREADME、監査tsconfig、外部Tool導入Python）が入り、実行設定9件がTooling側に入る。旧分類のSLOCは4,442→11,026。同じToolingファイル集合に現行LOC分類器を適用すると **4,480→11,276**、ファイル当たりの一致を[測定データ](../../../../reports/quality/tooling-complexity-review/measurements.json)で確認できる。

現行ESLint classicとSonarJS own-functionの規則を、各Refのimmutable blobへ同じ構文設定で適用した。endpointの座標・スコアを08の入力と照合し、最終の通常解析の行・列・値に一致した。CCの順位はnearest rank。Adjustedは `Σ(CC − 1)`。Cognitiveの順位と平均は正値だけが分母。 `>15` は観測用。作業時間や品質を表す判定指標には使用しない。

## 工程別実測

| 節目 | 測定数 | CC合計 | Adjusted CC | 増分 | Cognitive正値合計 | 主な設備の追加・変化 |
|---|---:|---:|---:|---:|---:|---|
| 初期 `211d221` | 176 | 281 | 105 | — | 123 | 生成のBenchmark/Smoke |
| 01 `7403d0c` | 399 | 861 | 462 | +357 | 506 | Git blob棚卸し、依存・構文・履歴、製品Goldenと検証 |
| 02 `0894a98` | 728 | 1,791 | 1,063 | +601 | 1,065 | Tool実行、正規化、文書/CI、Gate/Baseline、Coverage、Fixture |
| 03 `e1622cd` | 728 | 1,791 | 1,063 | 0 | 1,065 | 保存競合対策。対象外の製品・回帰に追加 |
| 04/04-A `c3bf780` | 728 | 1,791 | 1,063 | 0 | 1,065 | 既存設備で製品の分割を評価 |
| 05 `055c639` | 777 | 1,907 | 1,130 | +67 | 1,113 | 比較器+68、関連fixture/adapter差−1 |
| 06 `b0d3217` | 777 | 1,907 | 1,130 | 0 | 1,113 | Runtime調査。恒久の解析Scriptとして集計外 |
| 07 `c76d149` | 817 | 2,013 | 1,196 | +66 | 1,135 | Evidence入力契約+56、判定・比較・回帰の補強+10 |
| 08 `2938d3c` / merge `cd22468` | 817 | 2,013 | 1,196 | 0 | 1,135 | Gitで測定入力の同一性を確認。評価計測用コードはMarkdown内 |

### 同一ファイルと分布

初期からの21ファイルが全てbyte一致。固定176単位のCC 281・Adjusted 105・Cognitive 123は座標まで同じ。削除・変更ファイルは0。新規40ファイルに641単位・CC 1,732・Adjusted 1,091・Cognitive 1,012が分布。CC合計の増分1,732の内訳は基礎値+641と調整分+1,091。設備追加が約11.4倍の合計を作った。単位当たりAdjustedは0.597→1.464、製品は1.790→1.781。新規ファイル群の計測単位には大きな判断処理が多い。

| 指標 | 初期 | 最終 |
|---|---:|---:|
| CC平均 / 中央値 / p75 / p90 | 1.597 / 1 / 1 / 2 | 2.464 / 1 / 2 / 4 |
| CC p95 / p99 / 最大 | 5 / 11 / 25 | 8 / 19 / 75 |
| CC>15 | 1/176（0.57%） | 12/817（1.47%） |
| Cognitive正値数 / 平均 / 中央値 | 33 / 3.73 / 1 | 217 / 5.23 / 1 |
| Cognitive正値 p95 / p99 / 最大 | 11 / 43 / 43 | 18 / 101 / 143 |
| Cognitive>15 | 1/33（3.03%） | 12/217（5.53%） |

CC p95の順位は168→777。CC≤5は170→755で、最終の777番目は8だった。高CCの差は既存関数の悪化を示さない。階級別の確定数値は[分布](../../../../reports/quality/tooling-complexity-review/measurements.json)を参照。

### 最終の集中度

| 上位 | CC合計への寄与 / 2,013 | Adjusted CCへの寄与 / 1,196 | Cognitive正値合計への寄与 / 1,135 |
|---|---:|---:|---:|
| 1 | 75 (3.7%) | 74 (6.2%) | 143 (12.6%) |
| 5 | 274 (13.6%) | 269 (22.5%) | 454 (40.0%) |
| 10 | 381 (18.9%) | 371 (31.0%) | 575 (50.7%) |
| 20 | 527 (26.2%) | 507 (42.4%) | 712 (62.7%) |
| 10%（CC 82件、Cognitive正値22件） | 979 (48.6%) | 897 (75.0%) | 732 (64.5%) |

| 責務ファイル群 | 測定数 | Adjusted CC | Cognitive正値合計 | 計測ファイルSLOC |
|---|---:|---:|---:|---:|
| Repository監査・履歴・製品Golden | 223 | 357 | 383 | 2,462 |
| Runner、サマリー、Evidence、Gate | 142 | 222 | 120 | 1,067 |
| 文書・Workflow検査 | 36 | 147 | 204 | 611 |
| 標準Tool adapterとWorker辺 | 40 | 139 | 95 | 571 |
| 初期Benchmark・Smoke | 176 | 105 | 123 | 4,442 |
| 任意収集・Coverage・Security | 33 | 99 | 132 | 647 |
| 複雑度集計と比較 | 32 | 70 | 47 | 153 |
| 設備Fixture実行 | 79 | 29 | 12 | 620 |
| 設備Unit | 53 | 15 | 11 | 453 |
| 実行設定 | 3 | 13 | 8 | 250 |

責務はファイルの主用途で排他的に割り当てた。フォルダ単位の集計には複数入口から使う処理がある。必須のToolだけに各列を帰属させるには追加の動的計測が必要。多責務関数のスコアを推定で按分していない。

## Lineageと増加要因

| 由来 | 対応 | 実測・確認範囲 |
|---|---|---|
| 初期→最終 | Unchanged、Added | 21ファイルのblobとスコアを照合。40ファイルはAdded。パスの集合差であり、内部の実装思想や既存設備の置換まで同一視しない |
| 01 | Added | `collectAnalysis` とそのvisitorなど。Gitの新設を確認。 `scripts/audit/analyze.ts` がAdjusted +190。01の全ファイル寄与の合計は+357 |
| 02 | Added | `checkDocuments` と `checkWorkflows`（履歴 `06a00af`）およびadapter、core。外部Toolの結果をGate契約へ載せる一連の新設 |
| 05 | Added / Modified | `98cf737` の `complexityMetrics.ts` に集計と統計比較を追加。 `adapters.mjs` は出力組み立てを呼び出す。後工程の実測は既存のsummary/metricsを保持 |
| 07 | Extracted / Added / Modified | `ff8e8b9` で `core.mjs` とRunnerにあった一部の検証を型付き `artifactContracts.ts` へ寄せ、必須group・Golden・比較入力の拒否を強化。+56全てを移動と数えない |
| 残り | Ambiguous / Unmatched | adapter間の類似したcallbackは完全なsemantic lineageを主張しない。削除・結合が主因だとする証拠はない |

工程とファイル別の増分1,091は照合済み。個々の論理項の必要性、代替の可否、移動と新規への厳密な数値配分は未評価。必須の証拠機能と実装上の重複は[構造レビュー](equipment.md)を参照。

## 上位20件ずつ

同じ関数はCC順とCognitive順を同じ行へまとめた。座標はFinalのESLintの行・列。SLOCは対応するTypeScript ASTの範囲で空行とコメント行を省いた値。ネストした関数のSLOCを含むため合算できない。Cognitiveの未報告値は空欄。順位が同点の境界は正規出力の順を維持した。

| 関数 / 診断の座標 | CC順位・値 | Cognitive順位・値 | SLOC | 用途 |
|---|---:|---:|---:|---|
| `checkDocuments` / [documents.mjs](../../../../scripts/quality/documents.mjs#L91) 91:8 / 91:23 | 1位・75 | 1位・143 | 296 | 必須 docs |
| `collectAnalysis/visit` / [analyze.ts](../../../../scripts/audit/analyze.ts#L143) 143:32 | 2位・69 | 2位・106 | 153 | 監査/共通 |
| `collectAnalysis` / [analyze.ts](../../../../scripts/audit/analyze.ts#L21) 21:8 / 21:17 | 3位・53 | 3位・101 | 747 | 監査/共通 |
| `checkWorkflows` / [workflows.mjs](../../../../scripts/quality/workflows.mjs#L6) 6:8 / 6:17 | 4位・48 | 5位・47 | 107 | 必須 docs |
| `dependencies` / [adapters.mjs](../../../../scripts/quality/adapters.mjs#L119) 119:8 / 119:17 | 5位・29 | 7位・21 | 175 | 機能別 |
| `measure` / [integrated-generation-benchmark.ts](../../../../scripts/integrated-generation-benchmark.ts#L46) 46:1 / 46:16 | 6位・25 | 6位・43 | 184 | Benchmark |
| `coverage` / [coverage.mjs](../../../../scripts/quality/coverage.mjs#L21) 21:8 / 21:17 | 7位・24 | 4位・57 | 110 | 任意 |
| `metricChanges` / [core.mjs](../../../../scripts/quality/core.mjs#L543) 543:8 / 543:17 | 8位・21 | 13位・15 | 23 | 集計/共通 |
| `complexityValues` / [complexityMetrics.ts](../../../../scripts/quality/complexityMetrics.ts#L141) 141:8 / 141:17 | 9位・19 | 10位・19 | 20 | 集計/共通 |
| `category` / [common.ts](../../../../scripts/audit/common.ts#L67) 67:8 / 67:17 | 10位・18 | 16位・12 | 39 | 監査/共通 |
| `analyzeFunction/walk` / [functionMetrics.ts](../../../../scripts/audit/functionMetrics.ts#L32) 32:43 | 11位・18 | 17位・12 | 39 | 監査/共通 |
| `unused` / [adapters.mjs](../../../../scripts/quality/adapters.mjs#L348) 348:8 / 348:17 | 12位・18 | 11位・18 | 57 | 機能別 |
| `eslint` / [adapters.mjs](../../../../scripts/quality/adapters.mjs#L57) 57:8 / 57:17 | 13位・15 | 15位・14 | 62 | 機能別 |
| `externalLinks` / [analyses.mjs](../../../../scripts/quality/analyses.mjs#L294) 294:8 / 294:17 | 14位・15 | 9位・19 | 72 | 任意 |
| `report` / [test-reporter.mjs](https://github.com/kirishima677/trpg-dungeon-generator/blob/c76d149c2e229f00dd60e1b721ebc8b74acb16e9/scripts/audit/test-reporter.mjs#L2) 2:16 | 15位・14 | 10 | 29 | 監査/共通 |
| `semgrep` / [adapters.mjs](../../../../scripts/quality/adapters.mjs#L461) 461:8 | 16位・14 | 7 | 63 | 機能別 |
| `collectAnalysis/addEdge` / [analyze.ts](../../../../scripts/audit/analyze.ts#L36) 36:3 / 36:12 | 17位・13 | 14位・14 | 63 | 監査/共通 |
| `measureDuplicates` / [duplicates.ts](../../../../scripts/audit/duplicates.ts#L3) 3:8 / 3:17 | 18位・13 | 8位・19 | 103 | 監査/共通 |
| `reportMetrics` / [complexityMetrics.ts](../../../../scripts/quality/complexityMetrics.ts#L123) 123:1 | 19位・13 | 5 | 8 | 集計/共通 |
| `workerEdges/visit` / [worker-edges.mjs](../../../../scripts/quality/worker-edges.mjs#L17) 17:5 | 20位・13 | 8 | 33 | 必須 code |
| `loc` / [analyses.mjs](../../../../scripts/quality/analyses.mjs#L33) 33:17 | 10 | 12位・18 | 43 | 任意 |
| `documentContext` / [core.mjs](../../../../scripts/quality/core.mjs#L567) 567:17 | 11 | 18位・12 | 31 | 集計/共通 |
| `lines` / [lexical.ts](../../../../scripts/audit/lexical.ts#L34) 34:17 | 10 | 19位・11 | 43 | 監査/共通 |
| `callback:encounterLineFixture` / [encounter-generation-benchmark.ts](../../../../scripts/encounter-generation-benchmark.ts#L293) 293:47 | 11 | 20位・11 | 32 | Benchmark |
