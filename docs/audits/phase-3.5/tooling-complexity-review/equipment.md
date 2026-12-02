# 品質設備の責務・状態・証拠

対象は最終製品・設備 `c76d149`。実行入口の正本は [package.json](../../../../package.json)、必須groupは [run.mjs](../../../../scripts/quality/run.mjs#L77) と [CI](../../../../.github/workflows/ci.yml)。運用の説明は[コマンド一覧](../../../development/quality/command-reference.md)、決定理由は[ADR-0023](../../../adr/0023-quality-evidence-contract.md)を参照する。本監査で利用頻度、レビュー人数、人件費を計測していない。

## 設備の棚卸し

| 設備 / Module | 責務・入力 | 出力と利用側 | 利用区分 |
|---|---|---|---|
| Runner / `run.mjs` | CLI mode・group、Adapter順、必要結果。各stageを逐次実行 | tool単位JSON、標準出力、gate用結果配列 | 必須、任意、手動 |
| Process・構成 / `core.mjs` | `spawnSync`、環境、timeout、版・config digest、Gitの対象ファイル | raw stdout/stderr、実行結果、比較のfingerprint | 共通 |
| Tool adapter / `adapters.mjs` | TS/ESLint/依存/Madge/Knip/jscpd/Semgrep。固有の終了コードと形式を読取り | Findingとmetrics、graph等、Runner/Evidence | 必須と任意が混在 |
| 依存・独立グラフ / `worker-edges.mjs`・`scripts/audit/analyze.ts` | TypeScript ASTでWorker URLの辺を補う。監査はGitのblobから独立集計 | 依存グラフ、SCC、行列、違反、監査資料 | Worker補完は必須、独立集計は任意 |
| 文書・CI構造 / `documents.mjs`・`workflows.mjs` | Markdown token、TSの参照、ADR、Mermaid、YAMLとCIの契約 | Finding、文書数・図・参照数、docs Gate | 必須。個別入口も手動 |
| Node authored Coverage / `coverage.mjs`・`coverage-register.mjs` | 元TS/TSX ASTをIstanbulで計装、子プロセスのcounterを収集 | JSON/Lcov/HTML、分母とModule集計 | 任意。fixtureだけ設備検証 |
| 複雑度・補助解析 / `complexityMetrics.ts`・`analyses.mjs` | ESLint/SonarJS正値、native出力、SAST、Bundle、LOC等 | 座標・分布、比較差、任意Finding、raw artifacts | 任意・手動、静的/性能Workflow。strict-optionsは調査用 |
| 正規化・分類・Gate / `core.mjs` | 計測結果、Finding identity、件数付きBaselineと構成を比較 | JSON、Markdown、AI JSON、CSV、passed/failed | 共通。必須判定はmandatory結果 |
| Evidence入力 / `artifactContracts.ts` | tool・Baseline・保存した比較結果のread boundary、必須重複、Goldenのrefとfingerprint | 妥当な入力、比較可能性、拒否理由 | 必須と比較に利用 |
| 製品Golden / `scripts/audit/generation.ts` | 固定Seed、Work/Retry/Stage/Documentの正規化と初期Golden | 105ケースfingerprint、差分JSON、regression stage | 必須。初期captureは履歴 |
| 設備検証 / `verify-tools.mjs`・`*.test.mjs` | 一時コピーに正例・負例、Micro/Historicalと異常プロセス | 12必須Fixture、任意を含む19、設備Unit 28 | 必須と任意。隔離変異は07の再現 |
| CI集約 / `.github/workflows/ci.yml` | 6groupをmatrixで実行し、report存在とArtifact、aggregateで結果を確認 | SHA付き証拠、Quality Gate | 必須。任意Workflowとは入口が別 |
| 歴史・Benchmark / `scripts/audit/{baseline,compare,validate}.ts` の監査入口、`scripts/*-benchmark.ts` | 初回記録、比較、性能の固定入力・状態の採取 | 過去Report、比較、専用測定。 `audit:verify` の実体は `scripts/audit/validate.ts` | 歴史再現、手動、Benchmark |

各設備の利用区分は実行入口と静的参照に基づく。実際の利用頻度、廃止済みの外部呼出側は不明。 `audit:coverage` のnative出力は旧再現用で、現在のauthored率とは別の測定。08の一時コードは監査資料内にあり、通常の設備実行入口に含まれない。

## データフローと判断箇所

```mermaid
flowchart TD
  Scope["Source / Git ref / Tool config"] --> Run["CLI mode / stages"]
  Run --> Native["Native checks and subprocesses"]
  Native --> Raw["Raw streams and native artifacts"]
  Native --> Adapter["Parse and adapter-specific status"]
  Adapter --> Evidence["Validate live ToolEvidence"]
  Evidence --> PerTool["Tool JSON"]
  Evidence --> Decision["Finding identity, baseline diff and gate"]
  Base["Baseline and config digest"] --> Decision
  Golden["Independent product comparison"] --> Match["Check current ref and fingerprint"]
  Match --> Decision
  Decision --> Manifest["Quality report and summaries"]
  Manifest --> Compare["Read two reports and validate scope"]
  Manifest --> Artifact["CI requires report and uploads evidence"]
  Artifact --> Aggregate["CI aggregate uses matrix results"]
```

1. Tool固有の成功は各adapterが決める。TSの診断終了、ESLintの指摘終了、depcruiseの違反をnative契約ごとに許容する。 `execute` が保存したrawと、 `statusOf` のtimeout・ENOENT・signalは独立の事実。 `result` が成功＋Findingを `findings-detected` へ正規化。
2. `finding` がrule・path・symbol・構文/明示identityをhash化。 `compareFindings` が多重度を保った照合と件数差を作る。Baselineの正本は [quality-baseline.json](../../../../reports/quality/baseline/quality-baseline.json)。ruleの意味はTool/config、severityとmandatoryはadapter、最終の勝敗は `evaluateGate` と必須結果確認が所有する。
3. `checkedToolResults` は実行中のTool結果を確認し、 `checkedComparisonReport` は外部保存済みのReportを検証する。 `checkedBaseline` は別の信頼境界。現行Report v1は共通11フィールドで、環境、構成、scope、Tool結果、gate、Finding、Resolvedを保持。Toolの `metrics` は任意の内訳を許す。すべてのmetricsやArtifactを完全に型検証する共通schemaは存在しない。比較では結果の重複・未対応版・未計測、版、scope、構成を確認。 `not-evaluated` と測定済み0を維持する。
4. `run.mjs` regressionは旧比較JSONを消し、生成コマンドの完了後に最新commit・equal・両fingerprint・空差分を検証。合わなければ既に作成したTool結果を `execution-error` に訂正・再保存してから最終判定する。これは意図した順序で、途中のTool JSONだけで必須成功を判断できない。
5. `report` が同じ決定からJSON、Markdown、AI用JSON、CSVを出力する。形式ごとの用途と利用頻度は独立。比較は保存済みJSONを読む別実行。CIの `test -s` はファイルの存在を確認し、JSONの内容の独立検査を行わない。CIでは同checkoutでRunnerを実行し、コマンド成功・report存在・upload・集約の順で確認する。出力場所はgroupとSHAで追跡する。

## 依存と結合

設備だけを対象にした依存解析で、61ファイル中、実行時の固有内部import pair 53、型込み54。型だけの宣言行4（同じpairが実行時にも現れる3件を含む）、内部動的辺1。解決できた内部グラフのruntime SCCと型込みSCCはともに0。外部packageの6参照が一時解析設定で未解決。製品Gateの値の転記や、動的文字列・subprocessの完全な解決は行っていない。[計測結果](../../../../reports/quality/tooling-complexity-review/measurements.json)

| Module | 内部runtime in / out / 推移out | Exportと変更の波及 |
|---|---:|---|
| `core.mjs` | 10 / 1 / 1 | Process、config、identity、gate/report、SCC等をexport。Reporterの変更とGate判定を同ファイルでレビューする |
| `run.mjs` | 0 / 7 / 11 | CLI入口。import callerは無く、npm/CIが実行する。Modeの追加はstageと必須結果の条件に関係 |
| `artifactContracts.ts` | 4 / 0 / 0 | 7検証関数と2型を公開。実行結果と保存済み比較、Baseline、Goldenの消費側が異なる |
| `adapters.mjs` | 2 / 5 / 6 | 7つのTool関数。ESLint/Cognitive、依存の静的・Worker補完、未使用等が共通のTool結果へ接続 |
| `documents.mjs` | 3 / 2 / 3 | ADR章名、`checkDocuments`、`documents`、`markdown`。検査によりTS programやMermaidの有無が異なる |
| `scripts/audit/common.ts` | 11 / 0 / 0 | Git/AST/分類・監査出力。既存のGolden手順にも使われ、恒久のGateから間接参照 |

静的に見えない結合は `package.json` のnpm script、 `QUALITY_OUT` とcoverage用環境変数、TSX/Browser/外部バイナリ、 `dist`、保存済みGoldenと `quality-report.json`、GitHub job名。型・動的入口、同じexecの別optionsも別に管理する。 `madge`・外部CLI・fixture subprocessは特に内部静的辺だけでは把握できない。

## 状態の所有者と時間的結合

| 状態・所有者 | Writer → Reader / 寿命 | 失敗、未計測、破棄 |
|---|---|---|
| `run.mjs` の `tools[]` と `mandatoryPhase` | `add` → `report`、一CLI。Goldenのfallbackだけ後から状態を書き換える | 例外をexecution-errorに変え、結果の欠損/重複と必須判定。rawを残す |
| Processの状態 / `execute`・adapter | native rawとexit/signal/error → parse/normalize → tool JSON | unavailable、timeout、execution-error、configuration-error、success、findings-detected。失敗でmetrics値を成功0へ調整しない。skip相当は通過扱い外 |
| `checkDocuments` の `findings[]`、`metadata[]`、`metrics` と遅延TS program | pathを走査して追記 → ADR全体/Workflow → 結果、1呼出 | 壊れた参照・重複、repo index/linksを追跡。 `mermaidPromise` とJSDOM globalsはプロセス生存中 |
| Report・Baseline照合 / `core.mjs` | 旧fingerprintのMapを照合で消費 → new/existing/resolved → 4形式 | missing/invalid/config mismatchを拒否。部分groupの `resolved` の意味はAUDIT-015 |
| Coverage・Bundle / `coverage*.mjs`・`analyses.mjs` | child counter → raw JSON → empty母集団とのmerge → 相対path・summary。Bundleの `NODE_ENV` は一時変更 | 専用raw cacheは最初に掃除、環境変数はfinallyで復元。cwd/出力を共有する並行呼出は分ける |
| Fixture、CI Artifact | `verify-tools` tmp copy/readonly元 → 正負実行 → report。一時dirはexit hookで削除 | 全fixture結果を集め、1件でも不成功なら非0。強制終了時の走行中cleanupは未測定 |
| Saved reportの比較 | JSON2件 → shape、tool signature、scope、比較可能性 → diff | 破損schemaは非0、比較条件不一致は `comparable:false`。成功と「比較できなかった」を別状態にする |

状態は段階ごとの局所変数やTool結果で表現する。Reportには `gate.status`、`passed`、`complete`、`scope` が併存し、意味は評価有無・合否・全体性・対象。各値を独立に設定できることが範囲認識の負担となる。現状で同一groupの収集結果を後から集約する利用はCIが所有し、外部の任意なreport受入には [Evidence test](../../../../scripts/quality/artifactContracts.test.mjs) の適用範囲がある。

## Hotspotと削減の根拠

| 対象 | 実体・契約 | 分類と簡素化の見込み |
|---|---|---|
| `checkDocuments` 75 / 143 | 296 SLOC。pathごとのlinks、Mermaid、TS symbol、ADR収集がmode条件の内側でループし、失敗をFindingへ変換。走査後にADRのindex/相互参照・SCC・Workflowを確認。外部CLIは起動せず、FS・TS・Mermaid/JSDOMを利用 | **Essential** 各契約と全体の整合。**Defensive** 不正URI、壊れた図、大小文字、欠損、旧ID。**Accidental候補** ファイル単位のdispatcherにcheck群が入り、同一anchor対象を再lexする。パス別のIOキャッシュは現在6 lookup・4 targetなので単独の優先度は低い |
| `collectAnalysis` + `visit` 53/101 + 69/106 | 同じAST走査で依存、分類、型・symbol、複雑度の補助指標と規模。Git blobを読み、現行Toolとは独立の初期監査を再現 | **Essential** immutable ref・分類、Worker補助、未解決の証拠。**Transitional** 歴史的ASTのCC、履歴ベースの旧構成。使途別に案内する余地。現行dependency-cruiserだけでは旧測定を再現できない |
| `checkWorkflows` 48 / 47 とRunner | workflow構文、全group、失敗・skip、権限、action pin。Runnerには別のmust-result listがある | **Defensive** CIの設定破損の検出と実行時の集約は別の証拠。**Accidental候補** groupの文字列がRun登録・Stage・静的検査・CIに散在。独立な期待値と実値を保ち、照合境界を一箇所とする |
| `dependencies` 29 / 21 | depcruiseの判定をnativeに任せ、Worker URLの補助、行列・DOT、SCCをJS側で算出。architecture/runtimeを別呼出 | **Essential** type-onlyとruntimeの分離、Worker entry。**Accidental候補** 同じTS configとWorker edge走査を両呼出で実施。Toolの種類を変えず、同一CLI run内で実測上の重複だけ削る余地 |
| `coverage` 24 / 57 | 未実行ファイルもempty counterで追加。process reportsをmerge、path正規化、形式別出力、Module分類 | **Essential** 分母・元TS座標と子process。**Defensive** 旧rawの掃除。**Accidental候補** 同一pathの繰り返しresolve/filterと、分析側分類の重複。Browserは同じ計測条件でない |
| `compareComplexity`・`report` | `summarizeComplexity` をBefore/Afterで呼び、Afterの `populations` を再検証。Findingは全Baselineと照合してから各形式へ書く | **Accidental** 同じメモリ上でAfterの配列が再読取りされる。観測できたtoolを束ねずにResolvedへ出す判断はAUDIT-015。**Defensive** 保存済みReportと生のadapterを入口で検証する契約は維持 |
| 共通化・未確定範囲 | Tool結果の共通欄は小さいが、任意metricsと固有の終了規約は多様 | **Undetermined** 個別観測が不要になる比率、未使用の外部report consumer。全Tool共通schema、Plugin factoryの追加は変更理由を増やす |

CC 75は選択ifだけでなく、ESLint classicのloop、catch、短絡・fallback等の加算を含む。Cognitive 143は外側のファイルloopとmode、token/ADRのチェックがネストする。多責務のSLOCを小さく分けても、検査条件と契約が残ればAdjustedは単純には減らない。TS programの遅延共有と1パスの文書走査を保存した場合に、変更影響と依存を再評価する。[上位と所在](measurements.md)

Markdown Lintと独自docs検査は整形と意味契約が異なる。ESLint/Oxlint、depcruise/Madge、SAST、Knip、旧監査の重複は[比較案](improvement.md)で各々の検査を見比べた。
