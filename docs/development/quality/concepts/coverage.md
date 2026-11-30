# 元ソースを単位とするCoverage

Lineは実行した行、Statementは実行した文、Functionは呼び出された関数、Branchは分岐結果を数えます。分母はproviderの定義です。異なるproviderの率を単純比較しません。100%でもassertionの質、境界値、並行実行、任意入力の正しさは保証されません。

前工程のNative Node計測はtsx/Worker由来の異なるmodule URLが同じpathへ重複しました。またc8/tsxの小例では、変換時の`__name`helperが関数として元TSの位置へ現れました。V8の実行blockをsource mapで戻すだけでは、この環境で元の関数分母を保証できません。

今回の方式は元TS/TSXをIstanbul ASTでinstrumentし、その後esbuildでTS/JSXを下げて既存Nodeテストを実行します。counterの位置は変換前のASTなので、実行用helperにcounterを追加しません。inline source mapは診断用途で、Coverageの分母には元ASTを使います。

全Production .ts/.tsxを空counterで初期化し、各process/threadが保持した結果を同じrepository-relative pathへmergeします。未実行Sourceを0として含め、定義だけの.d.tsは実行対象から除外します。Test、Fixture、generated JSをProductionへ加算しません。

[手計算fixture](../../../../tools/quality/fixtures/coverage/expected.json)はpartial(true)を直接とre-export経由で呼び、fullを実行し、never/unseenは呼びません。元関数は4、呼んだ関数は2。Statement/Lineは6中3、if結果は2中1なので4指標とも50%です。同一Sourceを2経路から使っても分母は増えません。

全体計測は337 Source、元関数4,205を対象としました。4指標の実測値は[実測報告](../../../audits/phase-3.5/quality-02/coverage-analysis.md)を参照し、過去のnull値を書き換えません。

Node Unit/Integrationの範囲です。loaderを落とすWorkerのexecArgvやブラウザE2Eは無条件に合算しません。Module別を分け、未実行UIも分母へ含めます。一律の率を必須下限にはしません。
