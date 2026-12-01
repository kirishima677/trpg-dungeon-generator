# 事前検証とEncounter Validatorの読解順序

2026-12-01、Phase 3.5-04更新。Algorithm・判定条件・公開APIを変えず、AUDIT-002の変更集中を責務別に分けた。[ADR-0020](../../adr/0020-ordered-independent-validation.md)、[改善計画](../../audits/phase-3.5/domain-refactor-plan.md)、[前後比較](../../audits/phase-3.5/domain-refactor-results.md)を参照する。

## Preflight

公開入口は従来どおり`generation/preflight.ts#preflightGeneration`。既存type importも同じ入口を使える。入力は正規化済みSnapshotで、出力は必要条件の診断と重み付き候補、実効部屋数。生成成功の保証や探索は行わない。

```mermaid
flowchart TD
  Facade[preflightGeneration] --> References[checkWeightReferences]
  References --> Rooms[buildRoomCandidates]
  Rooms --> Materials[resolveRoomMaterials]
  Rooms --> Constraints[checkPreflightConstraints]
  Constraints --> Adjacency[隣接の必要条件]
  Constraints --> Topology[Graphの必要条件]
  Constraints --> Area[床面積の必要条件]
  Constraints --> Population[FactionとEncounter候補]
  Population --> Finish[最終診断と安定sortとdeepFreeze]
```

| 内部module | 読む責務と保護対象 |
|---|---|
| preflight/types.ts | Diagnostic、候補、材料、結果の型。facadeから互換re-export |
| selection.ts | ID重みのfirst-match/default、未解決参照の診断順 |
| diagnostics.ts | code/state/category/contextの構築、合計重み上限。探索や乱数は扱わない |
| materials.ts | Piece回転・bounds・重み、ContentKind別候補、必須Content、素材警告 |
| rooms.ts | 必須数、Themed/Unthemed、依存先の0重み候補、出現容量 |
| constraints.ts | 隣接、Graph、床面積の必要条件を既存順に検査 |
| population.ts | Factionの適格性と重み、Encounterの静的参照。実配置・Role探索は後段 |

ContentKindは明示したRecordで網羅性を型検査し、ループは既存のmonster/treasure/trap/object/npc/event順を維持する。必須Contentは任意生成の有効設定や0重みから独立して扱う。候補のDefinitionは入力Snapshotの参照を保ち、結果を従来と同じ範囲で凍結する。

診断は構築順も維持した上で、code/context/messageの既存比較で最後に安定sortする。条件の評価を一括並列化したり、最初のerrorで後続候補の評価を省略したりしない。

## 独立Encounter／Entity Validator

公開の`normalizeEncounterEntityOrder`、`validateEncounterEntitiesUsingModel`、`validateEncounterEntityPlan`は同じ入口・契約を維持する。型だけを信頼せず、未知Planの不正構造も従来のcatchとErrorへ返す。

```mermaid
flowchart TD
  Public[validateEncounterEntityPlan] --> Model[既存のupstream検証とModel構築]
  Model --> Facade[validateEncounterEntitiesUsingModel]
  Facade --> Size[canonical化とWorkと12 MiB確認]
  Size --> Envelope[基本条件と重複と索引]
  Envelope --> Encounters[Encounter参照とRoleと枠と公開条件]
  Encounters --> Entities[Entity参照と所属と容量とpayload]
  Entities --> Origins[required / encounter / optional由来]
  Origins --> Draws[必須内容とEncounter / Optional抽選記録]
  Draws --> Coverage[Skipと相互参照とEntry網羅性]
  Coverage --> Final[既存の最終再計算と完全一致]
```

| 内部module | 所有する検証 |
|---|---|
| validation/state.ts | そのpassだけの索引型、canonical比較、neverで表す既存reject |
| envelope.ts | 上流Identity、試行番号、全体上限、Key重複、部屋単位記録の数 |
| encounters.ts | 定義・重み・Role・Relation・適用条件・枠・重複・公開情報 |
| entities.ts | Group共通条件、所属、部屋上限、Snapshot展開サイズ、Origin検査の順序 |
| origins.ts | 必須、Encounter Entry、独立Optionalの個別不変条件と参照 |
| decisions.ts | 必須Content存在、Encounter抽選、Optional抽選。種類ごとの状態集合を混同しない |
| coverage.ts | Skip理由、逆参照、必須/任意Entry網羅性 |

run.tickと短絡条件を既存の段階に残し、再計算の前に同じ最初のErrorを返す。抽選記録やEntity数量をRNGの再実行で再現しない。任意の合法な数量を独立に検証する既存テストを維持している。

`invalid`は既存のEncounterStopを同じcode/messageで投げるnever宣言で、確認済みnullable参照を型が追跡できる。Origin unionには実行時JSON向けの拒否defaultを残す。Mapに同じpassで登録済みのResolution等、型が証明できない内部不変条件の断定は理由付きで残す。JSON cloneのasはRuntime Validationの代用とは呼ばない。

## 共通化と境界

新しいvalidation helperはGenerator/searchへ共有しない。Generatorから最後に既存Validatorを呼ぶ経路と、従来のModel/Resolver・最終再計算の共有境界はそのまま維持する。Geometryの実占有、bbox、Manhattan halo、ConnectorのRoom scope、独立Oracleを一つの汎用Utilityへ統合しない。

Composition、Graph、Placement、Routing、Faction、Encounter選択、Entity生成、Scenario、Integratedの探索・Retry・Budget・乱数は変更していない。Preflightの材料準備と独立Validatorの内部検査だけを変更した。

## 検証入口

分割後の指標、順序と共有状態の費用、拒否経路の限界は[Phase 3.5-04-Aの評価](../../audits/phase-3.5/domain-refactor-review/complexity-review.md)を参照。内部helperのphase順は型やLayer Ruleだけで保証されない。

[Characterization](../../../tests/domainRefactorCharacterization.test.ts)は20 preflight入力と30 Validator入力を、製品変更前に取得した期待値へ比較する。50ケースを2テストで実行し、候補の全出力hash、診断順、参照/入力不変、最初のError、全Work tick、サイズ・中断・予算を確認する。期待値の更新機能はない。

[generationPreflight](../../../tests/generationPreflight.test.ts)、[改変Plan](../../../tests/encounterGenerationValidation.test.ts)、[独立Oracle](../../../tests/encounterGenerationOracle.test.ts)、全105 Golden、互換性・公開分離、AUDIT-001の保存競合と実ブラウザも回帰対象とする。

## Phase 3.5-05の読取境界

完了したPlanIndexes / EncounterChecks / EntityChecksはreadonly propertyとReadonlyMap/ReadonlySetで後段へ渡す。OriginのWriter bundleにはcheckEntitiesが所有する書込先だけを残す。Runtimeのfreeze/guard、tick/first-error、phase順は変更していない。[ADR-0021](../../adr/0021-readonly-state-ownership.md)と[型の正負検証](../../../tests/applicationOwnership.test.ts)を参照。Map値の深い不変性やphase順の完全な型保証は未達である。

## Phase 3.5-07の到達性

[Valid Prefixの検証](../../../tests/encounterRejectionPaths.test.ts)で未到達だった4 draw拒否、Entry欠落、Skip条件を直接確認する。公開入口で先頭診断とWorkを固定し、保護条件を隔離環境で外したときの失敗で補強した。[F1・F2評価](../../audits/phase-3.5/tooling-refactor/results.md)
