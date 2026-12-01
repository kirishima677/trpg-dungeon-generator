# Phase 3.5-05の機械可読資料

Before `c3bf780` / After code・設備 `98cf737`。後続の文書/報告commitと区別する。集計定義・限界・手動判断は[結果](../../../docs/audits/phase-3.5/application-refactor/results.md)と[再現手順](../../../docs/audits/phase-3.5/application-refactor/reproduction.md)を参照。

| Artifact | 内容 |
|---|---|
| [before-after.json](before-after.json) | Scope別規模/CC/Cognitive/分布/順位/結合、直接・推移依存、export、設定 |
| [fixed-population.json](fixed-population.json) | 未変更責務4,301関数と抽出群の分離、readonly3fileの同一JS出力 |
| [function-lineage.json](function-lineage.json) | 対象fileの関数座標・手動抽出group・補完body token同一性 |
| [threshold-review.json](threshold-review.json) | 新規閾値候補と既存移動/新しい設備条件の分類 |
| [protected-boundaries.json](protected-boundaries.json) | Source差分、保護領域、既存testの変更なし |
| [skill-replay.json](skill-replay.json) | 前回04-Aのp95境界再現、今回の深さ/適合、未実装の自動lineage |
| [coverage-path-review.json](coverage-path-review.json) | 元TSのbranchMapで抽出箇所の未到達を手動評価、既存gapを区別 |
| [verification.json](verification.json) | 最終コマンド・件数・Coverage・Golden・観測性能・補助解析 |

Raw・巨大Coverage HTML・CodeQL DBをGitへ追加しない。近似のLexical SLOCと正式ESLint CCは別の測定方法。Cognitiveは正値母集団のみ、nullは未測定。推移依存はimport到達数で、実行call graphではない。資料中の手動評価はToolによる証明と区別する。通知/保存/Errorの正本は既存Architecture/ADRであり、本資料を第二の実装仕様にしない。
