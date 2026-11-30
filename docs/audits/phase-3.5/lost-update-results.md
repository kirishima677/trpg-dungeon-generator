# Phase 3.5-03: Lost Update修正結果

基準master: `0894a98`。修正は`eafa189`と`5f81e30`。原因と修正前失敗は[調査記録](lost-update-investigation.md)、方式は[ADR-0019](../../adr/0019-document-optimistic-concurrency.md)、現行契約は[Document保存](../../architecture/document-persistence.md)、操作は[利用者ガイド](../../document-conflicts.md)。

ローカルの必須ゲート・実ブラウザ・105 Golden比較は成功。[GitHub CI](https://github.com/kirishima677/trpg-dungeon-generator/actions/runs/46522907344)も全7job成功。機械可読の[検証記録](../../../reports/quality/lost-update/verification.json)、[前後比較](../../../reports/quality/lost-update/comparison.json)、[変更ファイルCoverage](../../../reports/quality/lost-update/changed-file-coverage.json)を併記する。

## 変更範囲

Repository、DB v8、編集セッション、MenuBar、SavedDungeonWindow、Markdown別窓と通知、関連Storeの読込情報を変更した。新規Runtime依存はなく、Generator・Domain Schema・Recipe・公開Projectionを変更していない。初回品質Baselineと既存105 Goldenは維持する。

## 原因と採用方式

AUDIT-001は、読込Snapshotの基準を保存へ渡さず、古い構造を無条件更新していたため発生した。修正前の実Repositoryテストは1件失敗（期待した保存拒否が起きなかった）。修正後はOpaque Revisionの比較と更新を同じtransactionで行い、古い更新・削除と削除後の保存を拒否する。

RevisionはDomain外に置き、DB v8で正本を新storeへ移して旧writerを隔離する。本文もDocument単位CASで保護するため、異なるFieldでも競合し得る。UIはローカル原稿・履歴を残し、最新内容の確認、破棄確認付き再読込、別IDコピー、Exportを提供する。保存中の追加編集はdirtyを維持し、旧世代の非同期結果は現在状態へ反映しない。詳細と代替方式比較はADRへ集約した。

## 検証

| 検証 | 結果 |
|---|---|
| quality:fast | 成功、40.937秒 |
| quality:gate | 全必須group成功、92.484秒 |
| 既存・追加Nodeテスト | 1,321件成功（前工程1,294 + 追加27） |
| Quality Unit / Tool fixture | 11件 / 必須12ケース成功。前工程の任意込み19ケースとは範囲が異なる |
| E2E | 7件成功（既存4 + 追加3）。実IndexedDB、通知欠落、複数タブ、実Markdown popup、自動保存、確認操作、ブラウザMigration |
| Compatibility | 129件成功。Node全体のsubsetであり二重加算しない |
| Golden | 105ケース完全一致。固定100 Seedの84成功/16失敗を保持 |
| 型・Lint・依存 | Source型エラー0、新規必須違反0、禁止依存0、Runtime SCC 0 |
| docs:check | Markdown、相対リンク、Mermaid、コード参照、19 ADR、Workflowの検証成功 |
| audit:probes / audit:typecheck | 成功。元probeもLost Updateなし・競合通知ありを実測 |
| analyze:all | 専用解析、SAST、未使用候補、複雑度、Bundle等を実行。指摘をAdvisoryとして保持 |
| analyze:coverage | 最終テストを実行し成功。元TS/TSXのIstanbul AST計測 |

macOS arm64、Node v26.13.1、TypeScript 6.0.3。時間は単発wall測定でcache・端末負荷を統制しておらず、速度改善を主張しない。任意解析は製品Sourceが同じ`5f81e30`で実行し、その後の3回帰ケースを含む最終Coverageを独立に再計測した。

## 定量比較

| 指標 | Before | After | 差分 |
|---|---:|---:|---:|
| Production SLOC | 36,356 | 36,665 | +309 |
| Test SLOC | 19,513 | 20,206 | +693 |
| Nodeテスト | 1,294 | 1,321 | +27 |
| Line Coverage | 86.47% | 86.75% | +0.28pt |
| Branch Coverage | 79.89% | 79.82% | -0.07pt |
| Function Coverage | 80.80% | 81.05% | +0.25pt |
| Statement Coverage | 84.47% | 84.60% | +0.13pt |
| Runtime SCC | 0 | 0 | 0 |
| 新規必須違反 | 0 | 0 | 0 |
| 解消した監査Finding | 0 | 1 | AUDIT-001 |

SLOCは同じ監査ToolでGit blobを計測し、空行・コメントだけの行を除外する。Test SourceはE2Eを含みFixtureを除く。Beforeは`0894a98`、Afterのcode/testは`c48a327`。CoverageのProvider/版と計測条件は同じで、元Sourceが337→343、分岐分母が11,766→11,951に変わる。分母の違いを含む全体率をそのまま示し、Branch率の低下を隠さない。

必須ゲート対象の新規指摘は0。既存ESLint 16件が関連保存／通知コードの修正に伴い解消し、未解消はESLint 2,773、型59、Markdown 102の合計2,934件。初回2,950件のBaselineは書き換えていない。型59件は既存tests/旧scriptの診断であり、全testの型がcleanとは報告しない。Semgrep 32、CodeQL 226は未確定候補として継続し、開発依存を含むnpm監査の既存9件も一括修正していない。

## 変更箇所のCoverageと未到達分岐

| 対象 | 行 | 分岐 |
|---|---:|---:|
| dungeonRepository | 96.10% | 95.83% |
| DungeonDB | 100% | 100% |
| editingSession | 100% | 94.11% |
| mainPersistence | 100% | 75% |
| DungeonPersistenceError / Metadata通知 | 100% | 100% |
| useDungeonChanges / beforeunload | 100% | 90% |
| PersistenceNotice / SavedDungeonPreview | 100% | 100% |

Repositoryは旧版補完の一部と、存在確認後の防御的not-found分岐が未到達。Sessionはnull基準でのopenと、競合状態なのに内部errorがない場合の防御分岐がNode未到達。mainPersistenceのUIだけの変更を通過する分岐、通知APIが未定義の経路も一部未計測である。ガードを消して率を上げていない。

MarkdownEditorWindow、SavedDungeonWindow、全体EditorはNode計測0%のまま。これらのpopup・auto save・保存別窓・reloadは実ブラウザで確認したが、その実行をNode率へ合算していない。MenuBarは既存のImport/picker等を含む全体で行58.55%・分岐45.56%。Coverage HTML/branch mapはignored cacheとCI Artifactで確認する。

## 調査事例とFinding

[対応状態](finding-status.md)へAUDIT-001のID、修正commit、検証、残存制約を記録し、元の監査Findingは保存した。[調査記録](lost-update-investigation.md)では仮説・反証、旧writerの追加発見、有効だったTool、Skill候補の責務と再利用前の課題を整理した。汎用Skill自体は一事例から作成していない。

## GitHub CI

実装・資料commit `79ad18aee64c9613bdfc274832ac443740bf2c0e`の[実行](https://github.com/kirishima677/trpg-dungeon-generator/actions/runs/46522907344)でcode/tests/regression/build/browser/docsと集約Quality Gateの全7jobが成功した。Linux/Chromiumでも確認済み。各groupのArtifactを14日保存し、[remote manifest](../../../reports/quality/lost-update/remote-ci.json)へjob・所要時間・Artifact・対象SHAを記録した。

この証拠を追加する後続commitは別のCIで検証する。masterの既存Required Check設定は維持し、Repository設定は今回変更していない。PR作成・マージは利用者の担当である。

## 制約

異なるFieldの自動Mergeは非対応。ブラウザはChromiumを対象とし、Safari/WebKitとFirefoxは未実施。旧版の接続がupgradeを妨げる場合は原稿を退避して閉じる。旧コードのSchema repairで旧storeが再作成された場合、その領域へ保存した原稿は旧画面からExportする。新版は旧storeを再取り込みせず、新版正本の上書きを防止する。

大規模Documentの端末別性能、保持heap、端末間同期は未評価。Node CoverageにMarkdownWindowとSavedDungeonWindowのブラウザ実行を合算しない。これらはE2Eで検証する。汎用Merge、履歴、クラウド保存、Library CASの改修は今回の対象外。
