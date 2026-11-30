# 正式なSource Coverage

対象は337の元TS/TSX Sourceで、同一pathを重複計上していません。元関数4,205は前工程のAST件数と一致します。

| 指標 | 実測 |
|---|---:|
| Line | 86.47% (10,290/11,900) |
| Branch | 79.89% (9,400/11,766) |
| Function | 80.8% (3,398/4,205) |
| Statement | 84.47% (13,571/16,066) |

[Istanbul集計](../../../../reports/quality/manifests/coverage-summary.json)にModule別、provider、scope、制約を保存しました。Node Unit/Integrationの範囲です。未実行React/Workerも空counterで分母へ含め、loaderを落とすWorkerやブラウザE2Eは無条件mergeしません。一律の率を必須下限にしていません。

[provider比較](../../../../reports/quality/manifests/coverage-provider-evaluation.json)は手計算可能な3 Sourceで検証しています。c8のscan root/includeを是正して未実行Sourceを含めても、tsxの`__name`helperが元の関数へ混入しました。V8 block/physical-line定義とAST statement定義も異なります。率の差をテスト改善と呼びません。

採用方式は元TS/TSX ASTへのIstanbul instrumentation→esbuild loweringです。計測counterは変換前の位置へ付くため実行用helperを分母へ入れません。[手計算fixture](../../../../tools/quality/fixtures/coverage/expected.json)では4指標とも50%が実測と一致し、re-export/複数参照と未実行Sourceを確認しました。

前工程のNative重複URLによる正式率nullは履歴として保持し、書き換えていません。[技術解説](../../../development/quality/concepts/coverage.md)も参照してください。
