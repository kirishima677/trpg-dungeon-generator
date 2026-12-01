# 仮想変更課題と局所性の評価

2026-12-01。Before `c3bf780`、After code `98cf737`。実際に仕様を追加せず、同じ仮想課題で調査先・変更候補を比較した。以下の件数は必要な入口の見積りで、作業時間・token・人間の理解時間を測ったものではない。必要なDomain仕様が増える費用を隠さない。

| 同じ仮想課題 | Beforeの必須Module / Function / Type | Afterの必須Module / Function / Type | 編集候補・テスト・資料 | 評価 |
|---|---|---|---|---|
| 旧Editor入力で新たな省略Fieldを補完する | dungeonRepository / normalizeStructure、saveMainEditorSnapshot / DungeonDocumentInput、DungeonDocument | mainEditorSnapshotとdungeonRepository / normalizeMainEditorSnapshot、saveMainEditorSnapshot / 同じ型 | 旧1→新1 fileで補完実装。ただしCAS呼出順を含め調査は1→2。Characterization・migration・concurrency、Document保存契約 | 補完を直接探せる。file横断は増えるため、保存順序の読解まで不要になったとは言わない |
| 組立後Reportに既存Workを使う集計を追加する | generationService / generateDungeonCandidate / GenerationReport、DocumentAssemblyResult、GenerationWorkBudget | assemblyReportとgenerationService / buildAssemblyReport、generateDungeonCandidate / 同じ型、budgetは消費APIを持たないview | 実装1→1 file、調査1→2。6ケースの期待値は仕様変更として独立再評価。integratedAssembly・Golden、Use Case表 | 会計と実行制御の境界が明確。失敗診断capの変更は依然Serviceで、何でもhelperへ集めない |
| 新しいEditorで保存中の追加編集を扱う | editingSession / createEditingSession、edit、save / EditingSnapshot<T>、EditingSessionOptions<T> | 同じModule/Function、readonly metadata view | Session本体1、接続するUI1以上、editingSession・dungeonSaveUi・実IndexedDB。保存契約・ADR-0019/0021 | metadataの直接代入をコンパイルで拒否できる。Tの深いMutation・参照再利用は依然呼出元の契約 |
| Encounter由来の後段検査を追加する | validation facade、entities/origins/decisions/state / validateEncounterEntityPlan、checkEntities、由来/抽選helper / PlanIndexes、EncounterChecks、EntityChecks、origin bundle | 同じModule/Function、completed collectionはReadonlyMap/Set、writerだけmutable | 由来検査1とstate型は必要時のみ、facade順序も確認。独立Validator・改変Plan・first-error/tick・既存Characterization。ordered-validation / ADR-0020/0021 | 読取側の誤更新を拒否。順序の型保証と狙った拒否への到達性は別問題。F1を解決済みにしない |

新しいProduct fileは2、公開facadeはそのまま、内部exportは2増えた。型による権限は改善したが、Directoryを跨ぐ追跡、型viewと実体の区別、Report helperの所有物の理解が追加費用になる。[所有権の正本](../../../architecture/application-persistence.md)にowner/writer/reader/寿命と順序を集約した。将来Server保存を追加する場合も、現行DexieのtransactionをHTTPの擬似transactionへ機械移植しない。期待Revision・create-only・競合/Error・原子性の実装契約を別途定義する。

設備の利用はLevel 2を基本に、今回仕様が求める本課題比較と独立マージ評価を追加した。軽微な変更で全監査を再実行する運用へ拡大しない。次回は入力Ref/設定/Sourceが同一なら既存証拠を再利用し、変更部分だけ追跡する。初期Skillの効果は、今回と前回の再分析を通した手順適合までであり、継続的な省力効果は未測定。
