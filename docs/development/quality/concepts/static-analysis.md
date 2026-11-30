# 静的解析の範囲

静的解析はプログラムを実行せず、記述とそのモデルから性質を調べます。動的解析は入力を与えて実行経路、時間、メモリ、Coverageなどを観測します。両方の成功を足して「全入力で安全」とは言えません。

Lexerは文字列をtokenへ分け、ParserはtokenをASTへ組み立てます。Compilerは名前解決と型検査を加え、ESLintは構文や型情報を規則へ渡します。例えば次の代入はCompilerで拒否できます。

```ts
const count: number = "three";
```

一方、仕様上不適切でも型が一致する代入は型検査を通ります。

```ts
function area(width: number, height: number) {
  return width + height;
}
```

式を走査するPattern Matchingは局所的な形を捉えます。Control Flowは分岐や合流、Data Flowは値の定義・利用、Taint Analysisは未信頼値から危険なsinkへの到達をモデル化します。型を持つ解析でも、外部入力や動的な参照の意味を全て復元できるわけではありません。

False Positiveは問題と報告した正常例、False Negativeは検出できなかった問題です。既知fixtureではTP/FP/TN/FNを比較できますが、実コードの真の問題集合が不明ならRecallを推定できません。Toolの起動失敗やparse errorは「Findingなし」ではありません。

本基盤ではCompiler/ESLint/依存の必須規則と、複雑度/未使用/重複/詳細Securityの候補評価を分けます。解析不能やprovider差はTool状態と制約に記録します。
