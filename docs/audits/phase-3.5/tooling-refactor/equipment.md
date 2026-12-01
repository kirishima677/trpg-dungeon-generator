# 品質設備の検出能力と前後比較

## 検査設備の契約

| 設備 | 正例・境界 | 負例・失敗 | 保証の限界 |
|---|---|---|---|
| Baseline比較 | 既存identity、行移動、同一Ruleの複数件、解消 | 同件数の置換・severity差・重複数増加・壊れた版と必須属性 | 偶然のhash衝突や全ての意味対応は分析対象外 |
| 必須Gate | 実行成功、必須の各IDを1件 | 未実行・重複・非必須結果、起動不能、timeout、外部signal、非0 | 必須アダプターの解析能力には既存の別Fixtureを使用 |
| Golden回帰 | 記録fingerprintと現在commitの出力 | 前回結果、欠損、部分比較、差分。実行前に前回比較を消去 | 105件の決定性を実測。他のSeedの網羅は別 |
| 補助比較 | 同一構成/版/scopeで計測済みの結果 | 破損JSON、未知版、欠損Tool、partial、未対応、scope/版差 | 完全なReport schema移行は行わない。安定fingerprintは入力の全同値を表さない |
| 複雑度 | 1、2要素、同値、重複、外れ値、増減、14/15/16、順序なし、同一Ref | 欠損・不正スコア・範囲不一致。母集団なしの分位点はnull | 正値Cognitiveの統計。全関数のCognitive平均は未取得 |
| 依存・未使用・重複 | 既存正例、runtime/type/dynamic/Worker辺、閾値を上下するclone | 既存禁止依存、循環、未解決、未使用、同一fixture内の限界 | CLI subprocessや外部契約の利用をKnipだけで判定しない |
| Coverage | 元TSを計装、alias重複・未実行の分母・既知branch | 旧nativeのhelper混入は別の測定。F1の0→正カウントは検査の到達を示す | Assertionと併読。BrowserをNodeへ合算しない |
| 文書とCI | Link・Symbol・Mermaid・ADR・Workflowの正負。集約successとReport実在 | failure/cancelled/skipped/空ファイルを隔離確認。必須groupが揃うことを要求 | 実GitHubの故障を強制して検証していない |
| Runtime | Phase 3.5-06の実Worker32回、残存0、Profiler3→0、Windowの負対照 | 既存の閉窓cleanup欠落、Workerを解除しないケースをテストが検出する範囲 | 測定定義は06と同じ。今回の追加GC/retainer検証・Worker heap・他ブラウザ計測は未実施 |

[ADR-0023](../../../adr/0023-quality-evidence-contract.md)の入口確認は通常の失敗を成功扱いから除く。補助計測の失敗はゲートの閾値にならない。対象外・非対応・スキップ・未計測・部分計測は各ReportのStatusまたは比較不可理由で表す。欠損と破損は証拠不足として拒否し、空配列を明示された0と区別する。全項目に共通したvalidation frameworkは導入していない。

## 前後計測

| 指標 | Before | After（設備・テストRef） |
|---|---:|---:|
| Production files / SLOC | 371 / 37,000 | 371 / 37,000 |
| Production関数 / CC / Adjusted | 4,357 / 12,119 / 7,762 | 4,357 / 12,119 / 7,762 |
| Production p95 / p99 / max / Cognitive正値合計 | 10 / 24 / 88 / 7,175 | 10 / 24 / 88 / 7,175 |
| Test SLOC / CC / Adjusted | 20,385 / 5,821 / 1,860 | 20,512 / 5,848 / 1,866 |
| Development Tool SLOC | 7,472 | 7,747 |
| Tooling関数 / CC / Adjusted | 777 / 1,907 / 1,130 | 817 / 2,013 / 1,196 |
| Tooling p95 / p99 / CC>15件 / Cognitive正値合計 | 8 / 21 / 12 / 1,113 | 8 / 19 / 12 / 1,135 |
| Node authored branch率 / line率 | 80.23% / 87.06% | 80.31% / 87.11% |
| Type診断 / ESLint既存指摘 | 59 / 2,742 | 53 / 2,383 |
| SourceとRuntime SCC / 禁止辺 | 0 / 0 | 0 / 0 |

測定定義、全分布、分母、ツール版・実行時間は[比較JSON](../../../../reports/quality/tooling-refactor/comparison.json)を参照。Scopeは重複する。Tooling Adjusted +66とCognitive +22は、入口の構造検証、失敗の扱いと対照テストの追加で説明できる。Toolingの閾値超過数と最大値は同値。新しいartifactContractsはrunnerの入力検証と比較条件を持ち、プロセス実行・永続化・設定の管理は既存run/coreに残す。型による実態の把握で多数のunsafe指摘が解消した。分岐を増やした費用は **Explained and Accepted**。BuildやWorkへの性能改善を主張しない。時間は同じマシン上の観測で、ばらつきがある。

F1の実測でdecisions.tsの4拒否側は各0→1、coverage.tsのEntry欠落は0→2、Skip理由の拒否は0→3。既存sourceの同一位置をIstanbul ASTのbranchMapで対応させた。率を個別関数へ割り当てず、テストの診断と併読する。

## 設備とSkillの再現性

04-Aの完全一致Ref e1622cdと315a4f4で、関数4,330→4,349、CC12,091→12,111、Adjusted7,761→7,762、p95 9→10、max186→88を再現。p95順位4,114→4,132に対し旧境界以下はAfterで4,124。固定母集団4,317件ではCC12,062→11,795、p95は9で、抽出先を含む全体との差を保つ。実機で同一Refの個別スコア・座標とsummaryを再取得し比較した。

| Lineageの問い | 適用した確認方法 |
|---|---|
| 同一・行移動 | 同一blob、path/symbolと座標、本文比較。行番号だけをidentityにしない |
| ファイル移動・Rename | 04-AのMoved、05の移動・改名をGit差分と本文で確認 |
| 同名・匿名・同一行・nested | columnと親scopeを分ける。同一行の2callbackは収集テストで区別 |
| Extract・Split・Merge | 04-A/06の抽出、1対多／多対1は変更の責務と記録の対象。単一スコアによる自動一致は保留 |
| 類似・削除と追加・曖昧 | 異なるliteral/演算を同値にせず、body候補が重なる場合はAmbiguousまたはUnmatchedとして保持 |

[Lineageの14例](../../../../reports/quality/tooling-refactor/lineage-review.json)はTypeScriptの構文座標を測り、対応は手動で分類した。同一行の2列と本文一致で曖昧になる例を分け、Merge/Splitを1対1に潰さない。

既存SkillのLevel 2に、結論を独立に評価するLevel 3の要素を加えた。05のbase増加とAdjusted不変、04-Aの分位境界と固定母集団、06の責務と実行時複雑性、今回の未計測・不一致・曖昧対応を評価対象とした。機械集計を再計算で照合し、別モデル・別Sessionでのレビューは未実施。意味上の関数対応・品質ゲートの修理優先度・変更受容は人間が確認する。設備の再適格性確認を本資料へ足し、別Skillや自動意味推論は追加しない。
