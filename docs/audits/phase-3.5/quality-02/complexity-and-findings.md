# 複雑度・候補・既存Findingの追跡

ESLint classicとSonarJSを0閾値で実行し、Production/Test/Toolingを分けます。CCとCognitiveの定義は異なり、SonarJSが報告しない0関数を推定して全関数平均へ混ぜません。詳細は最終manifestとTool別cacheを参照してください。

| 既存ID | 今回の状態 |
|---|---|
| AUDIT-001 | 未修正。Lost Updateは新Phase 3.5-03で独立修正 |
| AUDIT-005 | authored AST方式と手計算fixtureで正式source計測を確立。Nodeの範囲と未統合ブラウザ等は開示 |
| AUDIT-006 | Workflowと同等local gateを導入。Required Checkの実有効化は所有者設定を別に確認 |
| AUDIT-007 | tests/scripts/e2eを追加型検査・Lintへ含め、既存診断を個別基準化。全負債の修正完了とは扱わない |
| AUDIT-002/008〜014等 | 既存の設計・性能・未使用候補は継続。今回のTool導入を理由に一括修正しない |

新規Toolの候補は実際の問題、誤検出、設定誤り、未調査、既存IDとの重複、意図的な独立性へ分類して扱います。実コード全体の真の問題集合は不明なので、Recallや改善率を推測しません。

## 今回の検出と校正

| ID | 分類・状態 | 根拠と次の扱い |
|---|---|---|
| QUALITY-001 | Worker辺のTool限界・補足済み | 専用graphだけではnew URLを欠落。独立ASTとfixtureを維持 |
| QUALITY-002 | Coverage定義・Node範囲で解消 | helper/重複を元ASTの分母へ混ぜず、未実行を含める |
| QUALITY-003 | Madge互換性・回避済み | TS5 peer範囲外を明示、API出力と検出fixtureで評価 |
| QUALITY-004 | 既存診断・未解消 | 59型診断、102 Markdown等を個別基準化。全てを実害と断定しない |
| QUALITY-005 | 開発依存のadvisory・未調査 | 低4/中5、production-only0。到達性と適切な更新を別評価 |
| QUALITY-006 | Tool間環境漏れ・修正済み | Bundle後のNODE_ENVを戻し、監査scopeを明示。実buildの回帰テスト |
| QUALITY-007 | SAST検出限界・記録済み | CodeQL/CEの一致を安全性の証明としない |

[機械可読triage](../../../../reports/quality/manifests/finding-triage.json)は代表例の分類です。Knipのpublic/dynamic/framework/test-only候補やjscpdの独立Validator等は、全件確認済みとしていません。自動CandidateのIDを、確認済み不具合の件数へ読み替えません。
