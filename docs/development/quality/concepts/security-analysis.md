# Source・Sink・Sanitizer

Sourceは未信頼値の入口、SinkはHTMLや実行など危険な解釈の境界、Sanitizerはその解釈に合わせて安全な値へ変換する処理です。taint解析はこれらの間のデータの流れをモデル化します。

```ts
// 検出fixture。実サービスへ配布・実行しない。
el.innerHTML = location.hash;
el.innerHTML = DOMPurify.sanitize(location.hash);
```

SemgrepのローカルCEルールは値にfocusしたHTML sinkを定義します。代入式全体をsinkにすると、前の代入で汚染したelが次の安全な値の代入まで誤検出させるため、fixtureでSanitizerを含む正常例も確認します。

CodeQLはDBへ抽出してData Flow等のqueryを実行します。今回の独立fixtureではevalへの入力を検出し、同じ小例のDOM代入は検出しませんでした。これは実測された検出限界で、両者の一致やソース全体の安全性を主張しません。一般queryにGeneratorのMath.random禁止を期待せず、独自Semgrep policyで補います。

JSON.parse、innerHTML、JSX HTML等の候補は未検証入力/安全なsanitization/内部生成/既存Findingとの重複を調べます。静的パターンでGM/Player全出力の漏洩防止を証明しません。独立した公開sentinelテストを必須gateに残します。

Semgrepはlocal config、metrics/version check無効、専用settings/logをignored cacheへ出し、registry解析サービスやloginを必要としません。CodeQLはpublic repoの利用条件を確認し、SARIFをnativeのまま保存します。Code Scanningへ無条件uploadしません。Rule、engine、platformのライセンスは別に扱います。
