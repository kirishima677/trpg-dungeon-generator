# 必須品質ゲート

`quality:fast`は型、Lint、依存、実行時循環、基盤の自己テストとNodeテストを確認します。`quality:gate`は同じ内容に互換性・情報分離、105ケースGolden、Build、実ブラウザE2E、文書/ADR/Workflowを加えます。

| group | 必須内容 | 主な失敗条件 |
|---|---|---|
| code | tsc -b、全TS scopeの型ratchet、oxlint、ESLint、依存、自己テスト | 新しい型/Lint/禁止依存/循環、Tool失敗 |
| tests | npm test | NodeのUnit/Integration/Oracle失敗 |
| regression | 既存互換性subset、105 Golden | 保存/公開分離/Plan/Work/Markdown差 |
| build | npm run build | 型または本番build失敗 |
| browser | 既存Playwright E2E | 本番Worker、保存・公開・Previewの失敗 |
| docs | Markdown、リンク、図、明示参照、ADR、Workflow | 新規構文違反、壊れた参照・構造 |

ローカルとCIは同じgroupを利用します。CIはmatrixの全group成功を集約する`Quality Gate`を持ちます。失敗・取消・意図しないskipを成功へ変換しません。Required Status Checkの実有効化は[CI手順](ci-workflows.md)を参照してください。

既存のtests/scripts型診断と新規Lintルールの既存違反は、個別fingerprintを明示した初回Baselineで限定管理します。既存件数以下なら許可する方式ではありません。srcの新規型診断を追加許可する運用ではなく、通常のbuild型検査も別に実行します。

ESLintはPromise、await、switch網羅、Hooks規則をerror、unsafe系・型assert・any・exhaustive-depsをadvisoryに分類します。Node test runner自身が管理する`@types/node`のtest/it/describe/hook登録はknown safe callsとして限定します。任意Promiseを無条件に許可しません。React actの型由来等の既存候補は個別に記録し、ルール全体を無効化しません。

依存は現行の`src/model`、Worker、Repository等へ対応付けます。純粋Geometryが`src/editor`にあることを理由にDomainからの正当な参照を禁止しません。dependency-cruiserで解決できないWorker new-URL辺は、独立した小さいAST抽出で補足します。

Coverage下限、重複率、Cognitive上限、未使用候補、外部リンク、Semgrep/CodeQL、Bundleの一律上限は必須条件にしません。情報分離は既存の独立テストで確認し、静的なimport禁止だけで完全な漏洩防止とはみなしません。

<!-- code-ref: scripts/quality/run.mjs -->
<!-- code-ref: scripts/quality/worker-edges.mjs#workerEdges -->

RunnerのStage登録には実行操作と期待する結果IDを併記します。実行済み結果は欠落・重複を検査します。Stage登録とCI matrixのgroupは、それぞれWorkflow検査側の独立した期待値に照合します。 `--group` は `quality:gate` の単一グループ実行に使います。[設備の再適格性](../../audits/phase-3.5/tooling-simplification/requalification.md)
