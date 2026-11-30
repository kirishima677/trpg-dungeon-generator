# ADRの運用

ADRは現在の構造を説明するArchitecture文書とは別に、背景、代替案、判断、利点・欠点、不変条件、検証、再評価条件を残します。[索引](../../adr/README.md)と[テンプレート](../../adr/template.md)を利用します。

StatusはProposed→Accepted/Rejected、Accepted→Deprecated/Supersededを基本とします。Historicalは確認できた既存構造を後から記録するための状態で、当時の承認や議論を証明しません。Retrospectiveには記録日とUnknownのDecision Dateを分け、当時の判断理由を創作しません。

重要な技術選定、Layer/Public API、Schema、生成アルゴリズム・決定性・Recipe互換性、Worker/セキュリティ境界、主要依存、品質gate、負債受容ではADRを作成または再評価します。局所的な名称変更や軽微な修正の全てにADRは不要です。

1. 次の4桁IDと一つの判断を選ぶ。
2. 必須metadata/section、実コード・資料のEvidence、未確定事項を記入する。
3. IndexのID/Title/Status/日付/Record Type/Subsystemを同じPRで更新する。
4. `npm run docs:adr`と`npm run docs:check`を実行し、意味をレビューする。

Acceptedの過去判断を書き換えて歴史を改変しません。判断変更は新ADRを作り、旧ADRをSupersededにし、双方のSupersedes/Superseded Byを参照させます。相互参照・ID重複・循環・Index整合は機械検証します。誤字や壊れたリンクの補修は可能ですが、判断そのものの変更と区別します。

例: [ADR-0018](../../adr/0018-authored-source-coverage.md)は今回のCoverage方式を記録し、[ADR-0004](../../adr/0004-deterministic-random.md)は確認できた乱数構造と不明な過去判断を分けています。
