# H2の変更前後と再適格性確認

同じ定義・版で測定する。JS/TSの集計範囲はH1と同じで、Git追跡ファイルからsrc、通常tests、e2e、設備負例fixtureを除く。CCはESLint 10.16.0 / SonarJS 4.2.3、Adjustedは `Σ(CC − 1)`、Cognitiveは正値の合計、p95/p99はnearest rank。SLOCは退役直前Refの旧ASTで両ツリーを集計し、現行CLIの値とも照合する。Exportは同じ `tsconfig.quality.json` によるTypeScript Compiler APIの名前数。依存はdependency-cruiser 18.9.0の同じ型込みグラフから内部pairを数え、type-onlyとpreCompilationOnlyをruntimeから除く。[H1の計測定義](../tooling-retirement-h1/verification.md)

実行費用は同一macOS arm64端末・Node 26.13.1/npm 11.20.0、依存・外部Tool・Chromium導入済みの暖機キャッシュ、ローカル計測を直列で実行。wall、CPU、RSSを `/usr/bin/time -l` で採取する。端末全体の同時負荷は未統制。遠隔CIの時間とは比較しない。
