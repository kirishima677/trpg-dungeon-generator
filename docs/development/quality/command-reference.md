# 品質コマンド一覧

実際の入口は[package.json](../../../package.json)です。Tool/npmは[導入手順](tool-installation.md)、外部CLIの前提は同資料を参照。各実行の実測wall time、状態、環境は[実行manifest](../../../reports/quality/manifests/implementation.json)へ記録します。初回とcache再利用、CPU/peak memoryの未計測を区別します。

| Command (`npm run`) | 目的 | 分類 | 通信 |
|---|---|---|---|
| `quality:fast` | 日常の型/Lint/依存/基本テスト | Mandatory | 通常なし |
| `quality:gate` | PR/CIと同じ必須group | Mandatory | 通常なし |
| `quality:baseline` | 初回/明示承認の負債基準取得 | Optional / explicit operation | 通常なし |
| `quality:compare` | JSON前後比較 | Optional / explicit operation | 通常なし |
| `quality:verify-tools` | 正常/違反fixtureの検出能力 | Mandatory | 通常なし |
| `quality:test` | 正規化・ratchet・状態のUnit | Mandatory | 通常なし |
| `analyze:all` | 現行の任意解析一括と共通レポート | Optional / explicit operation | あり: registry/URL |
| `audit:full` | 必須ゲートと現行の任意解析、外部リンク | Optional / explicit operation | あり: registry/URL |
| `analyze:dependencies` | dependenciesの個別検証 | Optional / explicit operation | 通常なし |
| `analyze:madge` | madgeの個別検証 | Optional / explicit operation | 通常なし |
| `analyze:unused` | unusedの個別検証 | Optional / explicit operation | 通常なし |
| `analyze:duplicates` | duplicatesの個別検証 | Optional / explicit operation | 通常なし |
| `analyze:complexity` | complexityの個別検証 | Optional / explicit operation | 通常なし |
| `analyze:cognitive` | cognitiveの個別検証 | Optional / explicit operation | 通常なし |
| `analyze:semgrep` | semgrepの個別検証 | Optional / explicit operation | registry: install時のみ |
| `analyze:codeql` | codeqlの個別検証 | Optional / explicit operation | registry: install時のみ |
| `analyze:loc` | locの個別検証 | Optional / explicit operation | 通常なし |
| `analyze:coverage` | coverageの個別検証 | Optional / explicit operation | registry: install時のみ |
| `analyze:bundle` | bundleの個別検証 | Optional / explicit operation | registry: install時のみ |
| `analyze:hotspots` | hotspotsの個別検証 | Optional / explicit operation | 通常なし |
| `analyze:security` | securityの個別検証 | Optional / explicit operation | 通常なし |
| `docs:lint` | lintの個別検証 | Mandatory | 通常なし |
| `docs:links` | linksの個別検証 | Mandatory | 通常なし |
| `docs:mermaid` | mermaidの個別検証 | Mandatory | 通常なし |
| `docs:references` | referencesの個別検証 | Mandatory | 通常なし |
| `docs:adr` | adrの個別検証 | Mandatory | 通常なし |
| `docs:check` | checkの個別検証 | Mandatory | 通常なし |
| `docs:external-links` | external-linksの個別検証 | Optional / explicit operation | あり: registry/URL |
| `docs:textlint` | textlintの個別検証 | Optional / explicit operation | 通常なし |

通常出力は`node_modules/.cache/quality`です。`QUALITY_OUT`を設定すると報告先を切り替えます。quality:gateのCI groupは`--group code|tests|regression|build|browser|docs`で個別に実行できます。すべてのgroupが成功することが通常の完了条件です。

`analyze:all` と `audit:full` の旧AST（`custom-audit`）は個別の `audit:codebase` に分離しました。計測対象は現在の `quality-report.json` の `tools` を確認してください。再利用した出力先の `custom/` や `tools/custom-audit.json` は過去の実行結果です。Tool集合が異なる新旧一括レポートを `quality:compare` で比較すると、比較不能になります。[個別監査CLI](../codebase-audit-tools.md)

終了コードは、必須成功0/失敗1、任意分析の実行不能・不正設定等2を基本とします。Findingを正常に取得したAdvisoryは0です。Tool固有のraw exit codeとstatusはJSONへ残し、候補ありとTool失敗を混同しません。docs個別コマンドは同じBaseline/policyで新規違反をFailとします。

`quality:baseline`は`--capture --reason`が必須で、既存基準は`--replace`なしに拒否します。新しいTool/文書の必須違反を初回基準へ入れることも拒否します。`quality:compare`には`--before`と`--after`で統合JSONを渡します。元のGoldenを更新する処理は含みません。

副作用はignored cacheへの出力、buildのdist生成、Playwrightの管理用fake DB/ブラウザ検証、隔離fixtureの一時directoryです。実ユーザーのブラウザDBを監査scriptから操作しません。CodeQL DB、HTML、全rawはGitへ追加しません。

Phase 3.5-01の `audit:codebase`、`audit:generation`、`audit:compare` は現行入口です。旧baseline・Native Coverage・文書検証・保存probeはH1で退役しました。旧レポートを比較・再現する場合は[固定Refの手順](../../audits/phase-3.5/tooling-retirement-h1/history.md)を参照してください。

## 既存コマンドとの対応

| 既存 | 今回の扱い | 現行品質コマンド |
|---|---|---|
| `audit:codebase` / `audit:compare` | Git blob分析・旧JSON比較を維持 | 併用する |
| `audit:generation` | 105 Goldenとhashの契約を維持 | quality:gate regressionから同じcheckを呼ぶ |
| `audit:baseline` | 旧環境と当時の入力を固定Refで再生 | `quality:gate`、個別group、任意の `analyze:security` |
| `audit:coverage` | 旧Nativeのpartial形式を固定Refで再生 | 元TS/TSXの計測は `analyze:coverage` |
| `audit:verify` | 初期資料・固定基準を固定Refで検証 | `docs:check`、`quality:gate -- --group docs` |
| `audit:probes` | 初期とCAS修正後の期待値を各Refで確認 | 保存CAS・旧DB・実ブラウザの回帰は `quality:gate` |

旧履歴検証の差分を消すために過去Baselineや期待値を書き換えません。

編集箇所の即時確認には該当のテスト・解析・文書入口を利用できます。コミット前の `quality:fast` はcodeと全Nodeを実行し、PR前の完全 `quality:gate` にも同じ検査が含まれます。歴史用の調査では対象Refと当時のlockを合わせます。現行の生成回帰は `audit:generation` を必須で使います。[実行費用と履歴再生](../../audits/phase-3.5/tooling-rationalization/README.md)

## 複雑度の補助集計と比較

`analyze:complexity`の`tools/complexity.json`は既存のcyclomatic / cognitiveAboveZeroを保ち、lineとcolumn、scope別summaryを追加する。Production/Application/Repository/Generator/Test/Toolingを分け、Function数、CC総和、Adjusted、分布、nearest-rank順位・分位点、strict >15の件数/割合を記録する。Cognitiveは正値母集団のみで全関数統計はnull。`filesWithFunctions`は解析対象全file数ではない。

`quality:compare -- --before <quality-report.json> --after <quality-report.json>`は既存comparison.jsonに加え、complexity-comparison.jsonを出力する。両reportが同じTool/config/scopeでcomplexityを持つ場合だけ比較し、取得不能/不一致はnot-evaluated。Sourceの分岐総量と基礎値、p95境界以下の数、原因調査のtriggerを併記する。Triggerを新たなgate失敗条件にはしない。

既存の古いmetricsにも同じ補助計算を適用できる。新規設備は[scripts/quality/complexityMetrics.ts](../../../scripts/quality/complexityMetrics.ts)、[正負・境界fixture](../../../scripts/quality/complexity.test.mjs)。Nodeは既存指定の26系を使い、ToolingのTypeScriptはNodeの型除去で読み込む。製品のruntime依存・build工程は増やさない。

Functionの意味的Lineage、完全なcall graph、Cognitiveの0関数、関数別Coverageの按分、状態/順序の意味保証は自動化していない。必要な場合は[分析Skill](../../../.agents/skills/complexity-change-analysis/SKILL.md)の段階的手順でGit/AST/契約/Testを確認する。

## 証拠の欠損と比較の扱い

各gate groupは予定された必須結果が各1件あることを確認する。生成比較は現在のcommitと基準fingerprintを検査し、前回ファイルを再利用しない。quality:compareは版・構成・scope・結果の状態を検査する。壊れた入力は評価不能のReportに置き換え、終了コード2となる。比較条件不一致はcomparable=false、changedMetrics=null。調査用比較を正式ゲートへ追加していない。[設備評価](../../audits/phase-3.5/tooling-refactor/equipment.md)
