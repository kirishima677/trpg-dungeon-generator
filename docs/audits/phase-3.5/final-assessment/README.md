# Phase 3.5-08 全体回帰と最終評価

| 判定 | 結果 | 根拠 |
|---|---|---|
| Phase 3.5-08のマージ評価 | **B · Merge with Follow-up** | 比較条件を固定し、必須回帰と検査設備の再現を確認した。容量・実行時・構造の継続課題を追跡する |
| Phase 4への移行評価 | **B · Ready with Follow-up** | 現行の契約と上限内で開発を継続できる。影響範囲に応じた追加検証と、利用者による残存リスクの受容が条件。一般公開の判定は対象外 |

初期製品は `211d2218f24e4244bb0134c2b7437443150abf3f`（PR #38）、最終製品は `c76d149c2e229f00dd60e1b721ebc8b74acb16e9`（PR #45マージ後のmaster）。計測日は2026-12-02（JST）。工程ごとのmergeと実測ref、ツール版、lockと設定のハッシュを保存した。今回の差分は評価、運用案内、PR作成前のCI起動設定。製品と変更評価のコミットを識別する。[Ref manifest](../../../../reports/quality/final-assessment/refs.json)

## ダッシュボード

| 観点 | 最終状態と比較 | 根拠 |
|---|---|---|
| Product / Determinism | 105 Goldenが完全一致。固定100 Seedの84成功・16失敗が結果、Work、attempt/retry、診断まで対応。互換性129件 | [製品回帰](#製品回帰) |
| Persistence | CAS、DB v8旧writer隔離、競合通知なしの別タブ、Markdown競合、未保存原稿と再読込/コピーを確認 | [AUDIT-001](../lost-update-results.md) |
| Architecture | 実行時SCC 0→0。重点Validatorの分離で製品最大CC 186→88。Adjusted CC 7,647→7,762、Cognitive正値合計7,105→7,175、製品SLOC 36,356→37,000 | [構造と設備](structure-and-equipment.md) |
| Runtime | 最終の実Worker 32起動/32終了、残存0。別窓10回後のCDP GC後JS heapは06変更前92.43 MB、06変更後16.66 MB、今回16.67 MB | [RuntimeとBrowser](runtime.md) |
| Capacity / Browser | 1・10・40室の実候補と約19 MBの候補を復元。固定条件の100・200室は予算停止から復帰。Playwright Chromium / Firefox / WebKit 各7件成功 | [容量と互換性](runtime.md) |
| Tests / Equipment | Node 1,339、設備Unit 28、必須Fixture 12・全Fixture 19。Historical / Micro Golden、同一RefのCCとCognitiveが一致 | [検証記録](../../../../reports/quality/final-assessment/verification.json) |
| Finding / Risk | Lost Update修正維持、F1は指摘分を解消、F2は部分対応。容量、移植性、長期資源、設備の限界を追跡 | [Finding・リスク・引継ぎ](assurance-and-phase-4.md) |

Phase 3.5では、古い保存による上書きを防ぎ、検証と保存の責務を局所化した。進捗更新を設定パネルの購読から外し、閉じた窓の参照を次回の開窓で掃除する。CIは型・依存・回帰の個別結果と実行証拠を確認する。追加の構造には、CASの状態遷移、分割を跨ぐ依存、解析設備の維持費がある。製品の条件総量の減少は観測していない。Phase 4で保存・生成・公開・Workerの境界を変える場合は、変更別の再評価と利用者の判断を要する。[Phase 4の条件](assurance-and-phase-4.md#phase-4の進め方)

## 履歴

| 工程 | master上の節目 | 実施内容と出典 |
|---|---|---|
| 初期 | `211d221` / #38 | Node 1,287、E2E 4、互換性129。固定生成の基準、実行時SCC 0。authored Coverageは欠測。[初期監査](../README.md) |
| 3.5-01 | `7403d0c` / #39 | 構造・互換性・性能の基準取得、AUDIT-001〜014、Architectureと変更ガイド。[結果](../executive-summary.md) |
| 3.5-02 | `0894a98` / #40 | Gate、CI、独立解析、authored Coverage、基準とADR管理。初回必須指摘2,950。[結果](../quality-02/README.md) |
| 3.5-03 | `e1622cd` / #41 | CASとDB v8、編集セッション保護。Node 1,321、E2E 7。意図した保存契約変更。[結果](../lost-update-results.md) |
| 3.5-04 / 04-A | `c3bf780` / #42 | Encounter Validatorとpreflightの順序付き分割。p95・分割費用を確認し、F1/F2を分離。[実装](../domain-refactor-results.md)・[独立評価](../domain-refactor-review/complexity-review.md) |
| 3.5-05 | `055c639` / #43 | 保存時の旧値補完、Assembly会計、readonly所有権を明示。製品Adjusted CC増減0。[結果](../application-refactor/results.md) |
| 3.5-06 | `b0d3217` / #44 | 進捗購読の局所化と閉じた窓の参照掃除。WindowとWorkerの実測。[結果](../react-worker/measurements.md) |
| 3.5-07 | `c76d149` / #45 | F1の拒否経路、解析Golden、CIの証拠契約。型診断59→53、既存ESLint指摘2,742→2,383。[結果](../tooling-refactor/results.md) |

履歴の数値は各時点の定義と測定対象を引き継ぐ。初期と最終に同じ定義を適用した比較は[構造評価](structure-and-equipment.md)に掲載した。

## 製品回帰

| 契約 | 証拠 | 範囲 |
|---|---|---|
| 生成結果・診断順 | 比較器が105ケースを個別再実行。固定100のstatus・stage、Work配分と消費、選択attempt、retry、hash、統計、正規化DocumentとMarkdownが一致。fingerprint `9f33e72f5db513db41499e2ee15f64f25fdc3dad337f74a2d9d8449522fcf871` | 固定Recipeと5個の規模ケース。正規化はID・時刻等の非決定値を除外。実測時間の一致は保証範囲外 |
| 旧入力・独立検証 | 互換性129、公開Validatorへの改変Plan、Oracle、診断・Workを固定する50 + 16ケースとF1。現行RecipeとDocumentをNodeと実Workerから読み直す | 将来Schemaと未指定の入力分布は要再検証 |
| 保存の原子性 | Repository transaction、競合する構造とMarkdown、削除済みDocument、旧writer隔離、保存中の追加編集。実IndexedDBで3ブラウザの保存・Markdown・v7移行 | 端末間同期と自動マージは現行契約外 |
| GM / Player | 実Workerのrich Recipe、Player DOM・SVGに非公開sentinelが出ないこと、独立投影・公開Markdown/ZIPのテスト | 新規公開fieldや出力を追加する際にsentinelを追加する |
| UI / Worker | 3ブラウザE2Eと最終Runtime。実Workerの生成、取消と再生成、旧Jobの採用防止、候補の保存、別窓、StateとPreview | 実行環境・資源については[範囲](runtime.md)を参照 |

[比較の実データ](../../../../reports/quality/final-assessment/verification.json)、[初期Goldenのケースと正規化](../../../../reports/audit/generation-baseline.json)、[再現手順](reproduction.md)。

文書影響は **Updated**。監査索引、Finding状態、ロードマップ、PRテンプレートを更新した。製品仕様の文書改訂と新規ADRは **Not Applicable**。既存ADRの判断を再確認し、保存・生成・公開・品質ゲートの契約は現行どおり運用する。[Assurance Case](assurance-and-phase-4.md)
