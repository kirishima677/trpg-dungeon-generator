# 設備の変更前後と設計判断

対象は開始点 `375df11` と変更後のコード `26e667a`。前者は08-AとGitのblobが一致した設備の結果を再利用。後者は同じ解析器で再計測。ファイル集合は08-Aと同じ61 JS/TS入力で、scripts下の設備テスト・実行設定を含む。製品、通常のTest/E2E、負例用fixture、YAML、JSON、MarkdownはToolingの母集団外。Adjustは `Σ(CC − 1)`、分位はnearest rank。Cognitiveは正値だけを記録する。[測定と座標](../../../../reports/quality/tooling-simplification/metrics.json)

## 定量比較

| 指標 | Before | After |
|---|---:|---:|
| Toolingの計測ファイル数 / SLOC | 61 / 11,276 | 61 / 11,407 |
| 関数・評価単位数 / CC合計 | 817 / 2,013 | 837 / 2,056 |
| Adjusted CC / Cognitive正値合計 | 1,196 / 1,135 | 1,219 / 1,156 |
| CC p95 / p99 / max | 8 / 19 / 75 | 8 / 19 / 75 |
| CC >15 / Cognitive正値max | 12 / 143 | 13 / 143 |
| 設備の内部runtime / 型込みimport pair | 53 / 54 | 56 / 57 |
| 型だけの宣言辺 / 内部動的辺 / runtime SCC | 4 / 1 / 0 | 4 / 1 / 0 |
| 核となる検査の通常モード | 6 group / 必須結果15 | 6 group / 必須結果15 |
| `core.mjs` / `workflows.mjs` のruntime export | 24 / 1 | 25 / 2 |
| `artifactContracts.ts` のruntime / type export | 7 / 2 | 7 / 2 |

p95の順位は777→796。CC≤8が779→797件で、境界値8を維持。分布と座標はJSONに保存した。製品と通常のTest/E2Eの要約は一致。Tooling CC合計+43のうち+20が基礎値、+23がAdjusted。 `core.mjs` が+17、入力妥当性が+3、設備テストが+4、Stage Runnerが−2、Workflow検査が+1。候補の範囲を正しく判定する分岐と検査を追加した。時間・作業工数の減少はこの数値から導かない。

| 関数 / 系列 | CC / Cognitive Before→After | 理由 |
|---|---|---|
| `evaluateGate` | 8/4 → 10/6 | Baseline/configが有効な時だけ解消を評価。比較不能時は出力の分類をunknownにする |
| `compareFindings` | 3/1 → 4/1 | 解消候補に観測範囲を適用。重複・重大度・同数置換は既存の比較 |
| `findingResolutionScope` | 新設 6/4 | 成功・重複・pathの観測を判定する入口。内部のpredicateにも条件あり |
| `result` / 入力の `tool` shape | 10/2 → 12/4、8/1 → 11/2 | 適格な結果への追加証拠、保存済み読取り時の形状を確認 |
| `eslint` | 15/14 → 16/15 | 通常Lintで評価ファイル群を保持。新しい >15 の1件 |
| `checkWorkflows` + `hasRequiredQualityGroups` | 48/47 → 47/47 + 3/2 | 同じ期待値を別の実行入口から確認。関数外へ移動した判断は削減と数えない |
| `compareComplexity` | 4/3 → 4/3 | After検証を再利用。要約の責務は `summarizePopulations` に移り、旧公開入口はアダプタとして残る |
| `checkDocuments` / `dependencies` | 75/143 → 75/143、29/21 → 29/21 | hotspot本体を維持。既存のWalkerとtype/runtimeの契約を守る |

## AUDIT-015の境界

比較アルゴリズムに、解消を認定できる範囲を渡す。正本のFinding identity、severity、多重度、必須検査の新規判定は従来どおり。同じ比較結果からJSON、Markdown、CSV、AI用JSONへ出力する。CSVには確認済みのResolved行も含める。失敗はToolの状態、比較不能は `gate.comparable` と `unknown`、未測定はツール結果や `evaluatedPaths` の欠落・パス不一致で表す。成功し指摘が0件でも、実測パスと条件を確認できれば解消になる。

- TypeScriptは対象ファイルを同一プロセスの `--listFiles` で取得し、リポジトリの対象パスに限定する。設定エラーは指摘のある終了と区別する。ESLintはnative JSONのファイル記録を用いる。Markdownlintは明示投入したファイルと既存除外を用いる。型の任意調査は通常型検査と別のproducer。Evidenceが無い範囲については削除済みファイルも自動解消に含めない。
- `evaluatedPaths` は成功したToolが発行し、同一run中、解消判定が一意なToolごとのSetで読む。失敗・重複・欠測・異なる構成で範囲を推測しない。In-memory集合は比較の寿命内のみ。履歴/Artifactの比較は既存のversion、構成、scope、計測成功の照合に加え、ファイル範囲を持つproducerについてAfterの証拠を要求する。他の保存済み解析の比較条件は既存のscope契約を用いる。
- `schemaVersion: 1` のTool結果へ任意の `evaluatedPaths` を加えた。既存JSONは引き続き読める。旧Afterでファイル範囲が確認できない対象はResolvedを保留し、ツール・メトリックの比較と既存/新規の照合は既存条件を維持する。外部Report消費側の一覧や利用頻度は未確認。

## AUDIT-016の選択

BeforeはRunnerの `stages`、Runnerの必須ツール表、Workflow checkerのグループ一覧、CI matrixの4箇所にgroupキーがあった。AfterはRunnerの `stages` に実行操作と期待Tool IDを並置し、Checkerの独立した名前の契約、CI matrixと合わせて3箇所。選択は短縮・完全・単一groupの実行計画に集め、その計画に対し実際の結果が揃ったかを確認する。想定外のgroup指定は検査前に拒否する。

独立した名前の契約で、Runnerの登録キーとCIの実値をそれぞれ検査する。CI実行はマトリクスの6groupと集約1job。ローカルの期待Tool IDは実行から生成せず、欠落・重複は引き続きFail-Closed。Evidenceの検証とWorkflowの実行結果による集約は別。共通リストから実行と期待値を生成する案、RunnerからCIを生成する案は候補から外した。役割を束ねるだけで一致を自己証明してしまうためである。

新しい内部辺はRunner→Workflow checker、文書→既存Markdownlint設定、設備テスト→Workflow checker。Runner→checkerは文書経由で到達していた。監査対象のファイル群に新たなSCCを観測しなかった。Runnerが保持する選択済みStageは起動時に確定し、Tool結果には依存しない。実行時状態は既存の「逐次収集→Goldenの証拠確認→最終判定」。失敗時に結果を省略して成功とする経路は負対照で確認した。CIのpush対象に監査ブランチを追加してリモート検証を起動する。matrix・必須取得・判定は同じ。

## 保留と再評価

After正規化は既存入力の同一配列を2回から1回へ。getterによる呼出回数と出力の同値を小規模に確認し、性能短縮は主張しない。architectureとruntime-dependenciesのWorker補完を共有する案は、部分実行と同一CLIの寿命、TS設定の一致、別依存解析結果の価値に対し効果が小さいため保留。path・モードの仕様が変わる場合に再評価する。 `checkDocuments` は今後の文書契約の変更まで見直しを保留する。外部CLIの統合、設備の追加、品質閾値の更新は本件の差分に含まない。
