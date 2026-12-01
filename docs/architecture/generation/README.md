# Generation Architectureの読解順序

対象: 現行生成基盤。調査基準: `211d221`（2026-11-30）。As-Isと既知の制約を記述します。

1. [全体フロー・通常実行とReplay](generation-overview.md)
2. [各Generatorのアルゴリズム・制約・検証](algorithms.md)
3. [再試行・Checkpoint・Work予算](retry-and-budget.md)
4. [Assembly・保存](../application-persistence.md)
5. [WorkerとUI](../react-state-worker.md)

実装時から存在する各詳細資料も現行コードと照合しました。重複するAPI一覧や例を全て転載せず、以下を併用します。

| 段階 | API・実装 | 詳細資料・テスト |
|---|---|---|
| Random | `model/random` / `createRandomStreamFactory` | [乱数基盤](../../random/seeded-random.md), `randomSource`, `randomSampling` |
| Profile / Recipe | `generation/profile.ts`, `recipe.ts`, `context.ts` | [ProfileとRecipe](../../generation/profiles-and-recipes.md), `generationRecipe` |
| Composition | `composition/generator.ts#generateRoomComposition` | [部屋構成](../../generation/room-composition.md), `roomCompositionProperties` |
| Graph | `graph/generator.ts#generateDungeonGraph` | [Graph](../../generation/dungeon-graph.md), `dungeonGraphOracle` |
| Placement | `placement/generator.ts#generateRoomPlacement` | [Placement](../../generation/room-placement.md), `roomPlacementOracle` |
| Corridor | `corridors/generator.ts#generateCorridors` | [Routing](../../generation/corridor-generation.md), `corridorGenerationOracle` |
| Faction | `factions/generator.ts#generateFactionTerritories` | [Faction](../../generation/faction-territory-generation.md), `factionGenerationOracle` |
| Encounter / Entity | `encounters/generator.ts#generateEncountersAndEntities` | [Encounter](../../generation/encounter-entity-generation.md), `encounterGenerationOracle` |
| Scenario | `scenario/composer.ts#composeScenario` | [Scenario](../../generation/scenario-composer.md), `scenarioOracle` |
| Integrated | `integrated/generator.ts#generateDungeon` | [統合生成](../../generation/integrated-generation.md), `integratedControl`, `integratedRetryRegression` |

テスト名は`tests/`内の`.test.ts`ファイルです。各段階の成功は次段階の解の存在を保証しません。特にGraphは論理構造、Placementは物理配置の適格性、Corridorは確定経路を別々に評価します。

関連: [Architecture索引](../README.md) / [固定Seed基準](../../../reports/audit/generation-baseline.json)。計算量の一般論は実測の成功保証ではありません。

## Phase 3.5-04の事前検証・Validator内部構造

[順序を保つ検証の読解順序](ordered-validation.md)に、公開facade、内部moduleの責務、型の絞り込み、Work/診断/候補順、Characterizationと独立Validatorの境界をまとめています。Algorithm・Stageの入力/出力・Random/Retry/Workは変更していません。
