# Baselineと比較

過去の[Phase 3.5-01基準](../../../reports/audit)、[Generation Golden](../../../reports/audit/generation-baseline.json)、今回の[Quality Baseline](../../../reports/quality/baseline)を分けます。Coverage、Bundle、性能もそれぞれprovider/条件を記録します。

Quality初回取得は今回の仕様で明示的に認められた既存負債の固定です。通常実行は書き換えません。

```sh
# 明示取得。既存ファイルがある場合は拒否する
npm run quality:baseline -- --capture --reason "導入時の既存診断を個別固定"
# 更新が必要なときのみ、人間の確認・理由・新旧差を伴って --replace を加える
# Goldenはこのコマンドの更新対象ではない
npm run quality:compare -- --before path/to/before-quality-report.json --after path/to/after-quality-report.json
```

Fingerprintはtool/rule/path/最小構文と周辺symbol、またはimport辺などの意味的なidentityから作ります。行番号の増減だけをkeyにしません。Markdownは見出し階層と前後の内容も含め、別セクションの同じ強調や空行を件数だけで許可しません。同じidentityの複数出現は多重度も比較します。同件数の別違反への置き換えを許可しません。ファイル移動・symbol変更は保守的に新規扱いになることがあり、レビューなしに旧違反へ結び付けません。

New/Existing/Resolved/Changed Severityを分けます。Tool版、設定、対象・除外のFingerprintが異なる場合は比較不能であり、改善/悪化と断定しません。必須ゲートでは比較不能をFailとし、設定変更の影響を確認します。CPU/OSが違う時間は観察値として残します。

基準更新は、変更理由、関連仕様/ADR、対象Finding、影響、差分、検証、確認者をPRへ記載します。テスト失敗や新規違反を隠すための自動更新は禁止です。解消した負債はResolvedとして確認し、次の明示更新で除去します。

Generator仕様が意図的に変わる場合は、Generator/Recipeの版、互換性、旧新105結果とWorkを別に評価します。純粋refactorでは既存Golden一致が原則です。

<!-- code-ref: scripts/quality/core.mjs#compareFindings -->

ToolingのResolvedには、成功した検査・互換な構成・対象パスの証拠が必要です。 `quality:fast` で実行されないMarkdownlintは解消件数に含まれません。 `quality-report.json` のTool状態と任意フィールド `evaluatedPaths`、Gateの `scope` / `complete` / `comparable` を参照してください。旧Reportはv1のまま読めます。保存済み比較でファイル範囲の証拠を持たない旧Afterは、該当するLint/型診断のResolvedを保留します。Markdown・AI要約・CSVも同じ比較から生成します。CSVは確認済みResolvedの行を含みます。[変更の適用範囲](../../audits/phase-3.5/tooling-simplification/comparison.md)
