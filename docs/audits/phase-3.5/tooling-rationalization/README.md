# Phase 3.5-08-C1 品質管理設備の必要性と縮退候補

C1時点の評価です。承認後のH1退役・実測と履歴再生は [C2-01 / C3-01の結果](../tooling-retirement-h1/README.md) を参照してください。

H2の実行分離・初期履歴集計の退役、現行独立検査の検証は [C2-02 / C3-02の結果](../tooling-retirement-h2/README.md) を参照してください。

残存候補D1・R1・P1の採否とPhase 3.5の終結評価は [C2-03 / C3-03の結果](../tooling-rationalization-closure/README.md) に記録しています。

| 対象 | 推奨 | 削減効果 | 検出能力への影響 | 根拠・確度 |
|---|---|---|---|---|
| H1 旧baseline/Native wrapper、初期検証、保存probe | 履歴専用へ隔離し、現行入口の退役を検討 | 候補4ファイルの実測529 SLOC、Adjusted CC 25。入口4件。実際の純減はC2で計測 | 必須の生成・保存CAS・文書検査は現行入口で保護。歴史的な実ブラウザ・Native再現と手動利用は要確認 | 静的7出力は履歴Refで再生。現行の直接参照を調査済み。退役の確度は中 |
| D1 Worker依存の補助走査 | 同じcode group内の計算だけ共有を検討 | AST補助走査2→1の見込み。速度と純減は未測定 | architecture/runtimeのnative判定、別々の失敗とEvidenceを保持 | 同一Worker辺を実測。動作等価はC2の負対照が必要。中 |
| H2 旧ASTと履歴集計、任意一括 | 任意一括からの隔離を先に評価 | 関連本体は実測1,179 SLOC、Adjusted CC 263。入口隔離段階はコード純減0。外部起動1回が候補 | 旧計測定義、資産・alias、独立した通常テストと文書の読者を保護 | 歴史再生は確認済み。現行参照が残るため退役の確度は低 |
| R1 CSV / DOT / Matrix | 必要時生成を検討、外部読者確認まで保留 | 単一ローカルgateの出力上限1,075,082 byte。圧縮・速度効果は未測定 | native/判定JSON、範囲と未評価、旧読者を保護 | 同runのCSV全行と7列を照合。人・外部の利用は未確認。中 |
| P1 c8と設定 | 退役可否を別途評価 | direct dev依存1件と設定1件が候補。transitiveと実行費用は未測定 | 構成fingerprintの比較互換性に影響 | 運用側のCLI参照なし。構成IDと外部利用の確認が必要。低 |
| P2 必須の型付きLint、依存判定、回帰・独立fixture | 維持 | C1で採用する削減なし | 型付き7規則、runtime固有の循環、保存・公開・生成・CI失敗経路を維持 | 既存負対照、同じ入力のPoC、現行gate。高 |

## 判断

| 評価 | 結論 | 根拠 |
|---|---|---|
| C1資料のマージ | **B · Merge with Follow-up** | 測定付きの判断記録と再現手順を追加。外部利用の確認およびC2候補の採否を引き継ぐ |
| 設備縮退 | **C-R · 選択的な縮退を推奨** | H1を先行候補。別の標準Toolや大きな再編を先に導入する費用を避け、履歴Refと既存Reportを使う |
| 削減可能性 | **Promising** | 静的7レポートの再生と重複走査の証拠あり。対象4ファイルの移行、依存閉包、外部読者、異常系の実証はC2・C3で行う |
| 運用効率 | **Improvement Recommended** | ローカル完全gate 97.22秒、fast 45.12秒。直後の完全gateと重なる9結果、2回のWorker補助走査、CIの6 runnerで合計43 runner秒の依存導入を確認 |
| Phase 4へ移行 | **B · Ready with Follow-up** | 必須条件を最新masterで確認。既存の大規模候補・境界の追跡を継続。C1資料のマージや候補実装をPhase 4全体の待機条件にしない |

調査の開始RefはPR #48マージ後の `e8f2db278a5b9ec2fa16240169f0d253805a3514`。C1差分は調査資料と小さい計測JSON、索引・運用資料。製品・設備コード、CI構成、lock、テスト、品質基準とGoldenへの差は0件。ADR-0023の契約を適用し、設計採用時にADRの要否を再評価する。AUDIT-015 Fixed、016 Addressed、017 Partial、018 Openを引き継ぐ。追加の確認済み欠陥は見つからなかった。[Finding対応](../finding-status.md)・[ADR-0023](../../../adr/0023-quality-evidence-contract.md)

## 根拠と再現

| 読む資料 | 調査内容 |
|---|---|
| [品質要求と設備](requirements-and-tools.md) | 14要求、製品固有の判定と標準Toolの適用、独立性、版とライセンス、同一入力での差 |
| [実行経路と運用費用](lifecycle-and-cost.md) | 必須・任意・履歴の入口、直列計測、CI runner、08-Bの300秒timeout |
| [ReportとEvidence](reports-and-evidence.md) | 判定の正本、直接出力と派生、消費者の確認範囲、保存量 |
| [候補、設計案、C2・C3](candidates-and-plan.md) | 現行維持から再編までの比較、責務ごとの退役・保留条件、移行、受入、rollback |
| [実行とPoCの再現](reproduction.md) | 同一Refの計測、履歴7出力、既存fixtureによる2つの比較、検証範囲 |
| [機械可読の測定](../../../../reports/quality/tooling-rationalization/observations.json) | 測定Ref・実行状態、サイズ、ファイル別候補量、過去と現在の観測 |

08-Bの300秒timeoutは同じ製品・設備入力で再現しなかった。08-Bの遅延は複数のテストに現れており、当時のプロセスと負荷の時系列が無いため原因は未確定。検査を変更せず、単独Node 1,339、完全gateの15結果、互換性129、Golden 105、Chromium 7、全設備Fixture 19が成功した。観測の基準SHAで[リモートCI全7ジョブ](https://github.com/kirishima677/trpg-dungeon-generator/actions/runs/46810176267)も成功している。C1ブランチの最終HEADはPR時に同じ契約で確認する。

C2の最初の判断は、**H1の4入口を利用する手順・外部読者を確認し、履歴入口へ移す方針を承認するか**。D1は共有による実測効果、H2は通常テストと任意利用、R1はCSV/DOT読者を個別に確認する。C3は移行後に必須・任意・履歴の検出、Evidenceと負例を同じ入力で再検証する。[移行と受入の詳細](candidates-and-plan.md)
