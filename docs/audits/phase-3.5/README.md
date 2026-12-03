# Phase 3.5-01 監査索引

対象: `211d221`、2026-11-30。As-Isの確認と後続案を分けます。関連: [監査索引](README.md)、[Finding](findings.md)、[Architecture](../../architecture/README.md)。

最初に[Executive Summary](executive-summary.md)を参照してください。今回は調査・分析・文書化であり、製品のrefactorや発見した不具合の修正を混在させません。

| 内容 | 資料 |
|---|---|
| 全体規模、分類、言語、分布、工程別増加 | [codebase-metrics](codebase-metrics.md) |
| CC、認知的負荷の補助指標、token重複、型・コメント | [complexity-duplication](complexity-duplication.md) |
| import/外部依存、SCC、結合、matrix、unused候補 | [dependency-analysis](dependency-analysis.md) |
| Domain、Application、Repository、Frontend、Worker、Security、Testの確認範囲 | [subsystem-audit](subsystem-audit.md) |
| 実測の品質・生成・描画・保存・Bundle | [performance-baseline](performance-baseline.md) |
| 一意ID、重要度、確信度、根拠、影響・案・検証 | [findings](findings.md) / [findings.json](../../../reports/audit/findings.json) |
| 02〜06の対象、手順、完了、PR単位 | [refactoring-roadmap](refactoring-roadmap.md) |
| 決定性、互換性、保存・公開の保護 | [invariants-and-compatibility](invariants-and-compatibility.md) |
| 未評価と測定限界 | [limitations](limitations.md) |
| 開発者の読解・設計資料 | [Architecture Index](../../architecture/README.md) |
| 実行方法・出力schema・比較 | [Audit Tools](../../development/codebase-audit-tools.md) |

## 仕様の完了条件との対応

| 条件群 | 対応成果物・状態 |
|---|---|
| 全tracked分類・LOC・分布・大きなファイル・履歴 | metrics/historyと規模資料。分類は排他的で、総数/履歴純増の整合も検査 |
| AST関数・型・CC・認知的負荷・重複・dead候補 | symbols/complexity/duplicates/dependencies。正式Cognitiveは未測定、unusedは候補 |
| 依存・SCC・matrix・package・license | dependencies/packages/npm audit/outdated。取得日時と適用範囲を記録 |
| ArchitectureとGenerator全段階 | Architecture索引、Module Catalog、型/ライフサイクル/Geometry/Generation/保存/UI/Worker/公開/Test/Error/変更ガイド |
| 固定Seed・Golden・Work・互換性 | 105ケースhash、100 Seedの分母、再実行一致、互換性subset129件 |
| 品質・性能・Bundle | 基準Node 1,287、E2E4、type/build/lint、単発生成・Preview実測、raw/gzip/Brotli |
| Coverage | Native実行済みだがauthored率未確定。未達をnullと理由で開示。後続AUDIT-005 |
| 再利用ツール・比較 | TypeScript/Node、default cache出力、tracked基準保護、明示Golden capture/check |
| Findingと後続計画 | IDごとのseverity/confidence/effort/risk/changeKind、02〜06の具体案 |
| 既存機能の保護 | Source/既存Fixture/E2E/lock/型設定の差分なしを最終検証。既存tests期待値の変更・削除なし |
| 図/リンク/参照 | ローカルfile target、実Symbol/Path調査、Mermaid parser検証。remote/全anchorは未評価 |

文書数や図数だけで完了とせず、基準と限界を一緒に参照します。最終検証結果は[validation.json](../../../reports/audit/validation.json)です。

## 最終確認

追加した監査テスト7件を含む`npm test`は1,294件成功。製品・監査ツールの型検査、lint、本番build、diff checkも成功しました。[最終実行記録](../../../reports/audit/final-verification.json)と[図・リンク・JSONの検証](../../../reports/audit/validation.json)を参照してください。元の1,287件の品質基準、E2E4件、互換性subset129件はそれぞれの実行記録へ分けています。

[静的分析の独立再実行](../../../reports/audit/static-reproducibility.json)は7種の集計が一致し、[105ケースの生成再実行](../../../reports/audit/generation-comparison.json)もhashが完全一致しています。正式なsource CoverageとCognitive Complexityの欠測は、完了した測定と区別して開示しています。

## 後続工程の対応状態

この資料と元FindingはPhase 3.5-01時点の履歴です。AUDIT-001の後続修正は[Finding対応状態](finding-status.md)、[原因調査](lost-update-investigation.md)、[修正・検証結果](lost-update-results.md)へ記録しています。過去の測定値や監査原文を現在の結果で置換していません。

Phase 3.5-04のAUDIT-002は、[対象選定とCharacterization](domain-refactor-plan.md)、[構造改善とBefore/After](domain-refactor-results.md)、[Finding対応状態](finding-status.md)へ記録しています。

マージ済みPR #42のPhase 3.5-04-A評価は、[複雑度の独立分析](domain-refactor-review/complexity-review.md)、[変更課題比較](domain-refactor-review/change-impact-scenarios.md)、[マージ判定](domain-refactor-review/merge-assessment.md)、[再現手順](domain-refactor-review/reproduction.md)です。判定B、追加実装なし、最終判断は利用者が行います。

Phase 3.5-05は[計画](application-refactor/plan.md)、[実装と定量比較](application-refactor/results.md)、[仮想変更](application-refactor/change-impact.md)、[マージ評価B](application-refactor/merge-assessment.md)、[再現手順](application-refactor/reproduction.md)、[機械可読資料](../../../reports/quality/application-refactor/README.md)へ記録した。保存/会計境界とreadonly権限を改善し、AUDIT-002-F2は部分対応、F1は07で継続する。

Phase 3.5-06は[改善結果・マージ評価](react-worker/results.md)、[実行時・静的計測](react-worker/measurements.md)、[再現手順](react-worker/reproduction.md)へ記録した。購読範囲と閉じた窓の参照を改善し、大規模候補・Worker heap・ブラウザ差は継続評価。

Phase 3.5-07の[結果](tooling-refactor/results.md)、[検出能力と計測](tooling-refactor/equipment.md)、[再現手順](tooling-refactor/reproduction.md)を追加。F1の拒否経路、品質証拠と解析Goldenを確認した。F2の残存範囲は後続で再評価する。

Phase 3.5-08の[最終評価](final-assessment/README.md)で、初期と最終の同条件比較、製品回帰、容量と実行時、各Finding、Phase 4の移行条件を確認できる。

Phase 3.5-08-Aの[品質設備の構造監査](tooling-complexity-review/README.md)は、設備の工程別計測、証拠と判断の状態、限定簡素化案とPhase 4への影響を記録しています。

Phase 3.5-08-Bの[設備の限定的簡素化と再適格性](tooling-simplification/README.md)に、比較の観測範囲、必須groupの契約、回帰と独立した負対照を記録しています。

Phase 3.5-08-C1の[設備の必要性と縮退候補](tooling-rationalization/README.md)は、品質要求、実行費用、歴史再生、置換の限界を照合した監査です。履歴用入口を最初の候補とし、C2の個別承認とC3の再適格性条件を記録しています。

Phase 3.5-08-C2-01 / C3-01の[H1退役と再適格性](tooling-retirement-h1/README.md)に、旧4入口の退役、固定Refからの旧CLI再現、現行検査の確認結果を記録しています。

Phase 3.5-08-C2-02 / C3-02の[H2縮退と再適格性](tooling-retirement-h2/README.md)に、旧ASTの個別実行への分離、初期履歴集計の退役、現行の独立検証と旧レポートの再現方法を記録しています。

Phase 3.5-08-C2-03 / C3-03の[設備合理化の最終判断](tooling-rationalization-closure/README.md)に、残存3候補の採否、最終検証、Phase 3.5の終結評価とPhase 4への引継ぎを記録しています。
