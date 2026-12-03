# 退役の計測と再適格性確認

開始点はPR #49マージ後のmaster `17854d2`。前後のTooling母集団は08-A/Bから継承し、Gitで追跡するJS/TSからsrc・tests・e2e・設備の負例fixtureを除いたもの。測定定義は同じで、対象から消えたH1のファイルだけを差分とする。[集計の定義とコマンド](../tooling-complexity-review/reproduction.md#歴史測定責務集計依存)

SLOCは `audit:codebase` の静的レポート、CC/Cognitiveは `analyze:complexity` の同じESLint/SonarJS規則。Adjusted CCは各計測単位の `CC - 1` の和。Cognitiveは正値だけの合計。Exportは同じ `tsconfig.quality.json` とTypeScript Compiler APIの `getExportsOfModule` でファイルごとの名前を数えた。依存はdependency-cruiserの型込み出力から同じ2端点間を1 pairとし、型のみとpreCompilationOnlyを除いたものをruntimeとして集計した。

保護対象の配列・設定はGit diffで照合する。判定Evidenceは `evaluatedPaths`、必須結果の欠落・重複、実測0と未測定、同数置換、severity、stale Golden、Fail-Closedを確認する。MicroとHistoricalを含む設備Unitの正例と、独立した負対照は同じ既存テストを使用する。隔離実行の方法は [08-Bの負例手順](../tooling-simplification/requalification.md)、[07の再現手順](../tooling-refactor/reproduction.md) を参照する。

前後のローカル所要時間は同一端末の単発のwall秒。NodeとChromiumを揃え、インストール後のキャッシュを使用し、計測同士を直列実行する。端末負荷・ブラウザの初期状態は制御していない。
