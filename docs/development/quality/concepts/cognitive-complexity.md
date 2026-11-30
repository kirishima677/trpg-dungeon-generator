# 認知的複雑度

Cognitive Complexityは制御の流れを人が理解する負担の補助指標です。分岐だけでなく、ネストや制御構造の連続を評価します。実際の読みやすさ、命名、Domain知識、API契約まで一つの数値で表すものではありません。

```ts
function nested(a: boolean, b: boolean) {
  if (a) {
    if (b) return 1;
  }
  return 3;
}
```

fixtureのflatとnestedはどちらもCC3です。SonarJSではflatのCognitiveは2、nestedは3として報告され、内側ifのネストによる負担が反映されます。Boolean演算の組合せなどは専用ツールの実装に従い、自前のネスト数を正式Cognitiveと呼びません。

本基盤は`sonarjs/cognitive-complexity`の閾値を0にして非0関数を収集します。複雑度0の関数はこのRuleから報告されないため、全関数の平均値はnullです。閾値超過一覧、最大、Module集中箇所を示し、分母のない平均を推測しません。

SonarJSの一般的なsmellもAdvisoryです。Backtracking、Routing、Retry、独立Validatorに必要な複雑性を考慮し、変更頻度・責務・関連不具合・テストと合わせて評価します。短期間のAIコミットを長期の人間の変更頻度と同じ重みで解釈しません。

[ADR-0014](../../../adr/0014-gates-and-ratchets.md)に従い、一律上限でアルゴリズムを不自然に分割しません。
