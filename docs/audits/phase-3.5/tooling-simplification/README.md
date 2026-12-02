# Phase 3.5-08-B 品質管理設備の限定的簡素化と再適格性確認

PR #47がマージされたmaster `375df110cb9a79b455d36ace795f9b6c26d55611` から作業を開始。計測対象のコードは `26e667a801fe3204e29ad16f30acf1ed72ebde47`。既存Gateの検出能力と製品回帰を確認する。比較定義を揃え、Phase 4に関する従来の残存リスクを引き継ぐ。[08-Aの監査](../tooling-complexity-review/README.md)

## 変更と判定

| 対象 | 状態 | 内容 |
|---|---|---|
| AUDIT-015 | **Fixed** | 正常完了した検査の実測パス内にある指摘だけを、比較可能なBaselineに対してResolvedとする。未実行のMarkdownlint 102件の誤表示を除く |
| AUDIT-016 | **Addressed** | Stage選択と結果の要件を隣接させ、ローカル登録・CI matrixを独立した6groupの契約と照合。実行済み結果、集約の失敗伝播は引き続き別に検証 |
| AUDIT-017 | **Partial** | AfterのCC/Cognitive配列を1度だけ検証し、要約と順位の比較に再利用。依存解析のWorker走査は同一CLIでの共有寿命を増やす費用があるため現行のまま |
| AUDIT-018 | **Open** | `checkDocuments` の本体を維持。文書の検査契約に変更が生じた時に評価する |

構造評価は **Improved（限定範囲）**。Stage選択と必須結果選択が同じ実行計画を参照し、Afterの重複検証が減った。Tooling Adjusted CCは1,196→1,219。主な増加は必要なファイル範囲の判定・Evidence形状の検査と負対照。最大CC 75 / Cognitive 143と内部の実行時SCC 0を維持した。[前後比較](comparison.md)

マージ評価は **B · Merge with Follow-up**。判定の正確性と既存設備の検出能力を個別に確認した。既知の適用範囲での再適格性、対象commitの検証内訳、Reportの外部利用者の未確定事項は[再適格性](requalification.md)を参照。Phase 4は **B · Ready with Follow-upを維持**。保存・生成・公開の既存判断、上限・ブラウザ・長期リソースの留保を[08の移行条件](../final-assessment/assurance-and-phase-4.md)から引き継ぐ。

文書影響は **Updated**。既存の[ADR-0023](../../../adr/0023-quality-evidence-contract.md)に定める欠測と0・証拠と判定の契約を実施した。Report v1の追加情報と読取り上の注意を[運用資料](../../../development/quality/baseline-management.md)に追記。新規ADRは該当なし。検査用fixture・テストの差分とCI起動対象以外の製品、依存、適用規則、閾値、Golden/Baselineは差分検査の対象。
