# Module Catalog / Directory Guide

対象: `211d221`、2026-11-30。Pathは実際の配置です。各Moduleの数値と依存は自動レポートから取得し、役割・変更リスクは実装調査から付与しています。全helperを同じ粒度で列挙する資料ではありません。

## Presentation.Entry

Path: `src/App.tsx / src/main.tsx`。files 4 / SLOC 220。

| 項目 | 内容 |
|---|---|
| 責務 | queryによるlazy画面選択とWindow境界 |
| Public API / 読むSymbol | App, WindowLoader |
| Input → Output | query / props → screen |
| Side Effects | DOM / dynamic module load |
| Invariants | 無関係な画面を初期chunkへ混ぜない |
| Dependencies | Presentation |
| Dependents | entry / public API |
| Tests | 構造/実行経路テスト・E2Eとcatalog隣接Moduleを参照 |
| Change Risks | routeとchunkの変更で別窓起動へ影響 |

最大ファイル: [src/App.css](../../src/App.css)（184 physical LOC）。大きさだけで分割を推奨するものではありません。

## Domain.Models

Path: `src/model/`。files 27 / SLOC 1519。

| 項目 | 内容 |
|---|---|
| 責務 | Document、Definition、Instance、参照条件のFactory/Normalizer/Resolver |
| Public API / 読むSymbol | createDungeonDocument, createPlacedRoom, validateDungeonDocument, resolveEncounter |
| Input → Output | unknown / Definition / Document → normalized model / diagnostics |
| Side Effects | FactoryのID・初期時刻発行以外は主に純粋 |
| Invariants | 参照一意性、Snapshot独立、Origin、公開属性 |
| Dependencies | Editor.Support, Utilities |
| Dependents | Application, Database, Domain.Generation.composition, Domain.Generation.encounters, Domain.Generation.factions, Domain.Generation.graph, Domain.Generation.input, Domain.Generation.placement, Domain.Generation.scenario, Domain.Random, Editor.State, Editor.Support, Fixtures, Geometry.Routing, Library.Support, Presentation, Publication, Repository, Tests, Tooling, Utilities |
| Tests | tests/connections.test.ts, tests/contentEditor.test.ts, tests/contentLibrary.test.ts, tests/contentMigration.test.ts, tests/corridorGenerationOracle.test.ts, tests/corridorNetwork.test.ts, tests/corridors.test.ts, tests/dungeonCommands.test.ts, tests/dungeonValidation.test.ts, tests/encounterDiagnostics.test.ts |
| Change Risks | Schema、Snapshot、全Editor・出版へ波及 |

最大ファイル: [src/model/entity.ts](../../src/model/entity.ts)（130 physical LOC）。大きさだけで分割を推奨するものではありません。

## Domain.Random

Path: `src/model/random/`。files 8 / SLOC 210。

| 項目 | 内容 |
|---|---|
| 責務 | シード付き乱数と抽選・数量・限定Dice |
| Public API / 読むSymbol | createRandomStreamFactory, randomInt, weightedPick |
| Input → Output | Seed/path → stream / sample |
| Side Effects | SHA-256初期化、明示generateRandomSeedのcrypto |
| Invariants | 版・符号なし状態・消費順・bias拒否 |
| Dependencies | Domain.Models |
| Dependents | Domain.Generation.composition, Domain.Generation.corridors, Domain.Generation.encounters, Domain.Generation.factions, Domain.Generation.graph, Domain.Generation.input, Domain.Generation.integrated, Domain.Generation.placement, Domain.Generation.scenario, Fixtures, Generation.State, Presentation, Tests, Tooling |
| Tests | tests/generationPersistence.test.ts, tests/generationRecipe.test.ts, tests/randomDice.test.ts, tests/randomIntegration.test.ts, tests/randomSampling.test.ts, tests/randomSource.test.ts |
| Change Risks | 全Generatorの決定性とGolden |

最大ファイル: [src/model/random/seed.ts](../../src/model/random/seed.ts)（43 physical LOC）。大きさだけで分割を推奨するものではありません。

## Domain.Generation.input

Path: `src/model/generation/ root files`。files 9 / SLOC 2049。

| 項目 | 内容 |
|---|---|
| 責務 | Profile/Request/Snapshot/Recipe/Context、preflight、Work Budget |
| Public API / 読むSymbol | normalizeProfile, createGenerationRecipe, buildGenerationContext |
| Input → Output | settings and libraries → fixed Recipe / Context |
| Side Effects | hash・stream factory構築、Repositoryなし |
| Invariants | サイズ・版・fingerprint・必要条件・read-only index |
| Dependencies | Domain.Models, Domain.Random, Editor.Support, Library.Support, Utilities |
| Dependents | Application, Database, Domain.Generation.composition, Domain.Generation.corridors, Domain.Generation.encounters, Domain.Generation.factions, Domain.Generation.graph, Domain.Generation.integrated, Domain.Generation.placement, Domain.Generation.scenario, E2E, Fixtures, Generation.State, Generation.Support, Presentation, Repository, Tests, Tooling, Worker |
| Tests | tests/corridorGeneration.test.ts, tests/corridorGenerationOracle.test.ts, tests/dungeonGraph.test.ts, tests/dungeonGraphOracle.test.ts, tests/encounterGeneration.test.ts, tests/encounterGenerationOracle.test.ts, tests/encounterGenerationValidation.test.ts, tests/factionGeneration.test.ts, tests/factionGenerationOracle.test.ts, tests/generationPersistence.test.ts |
| Change Risks | 全Stage入力と再現性、UI Formとの同期 |

最大ファイル: [src/model/generation/profile.ts](../../src/model/generation/profile.ts)（769 physical LOC）。大きさだけで分割を推奨するものではありません。

## Domain.Generation.composition

Path: `src/model/generation/composition/`。files 9 / SLOC 1761。

| 項目 | 内容 |
|---|---|
| 責務 | 部屋構成の必要条件とCSP |
| Public API / 読むSymbol | generateRoomComposition, validateRoomCompositionPlan |
| Input → Output | Context → RoomCompositionPlan |
| Side Effects | 凍結Result、局所乱数・Work |
| Invariants | Theme数と必須構成・候補の適格性 |
| Dependencies | Domain.Generation.input, Domain.Models, Domain.Random, Utilities |
| Dependents | Domain.Generation.corridors, Domain.Generation.encounters, Domain.Generation.factions, Domain.Generation.graph, Domain.Generation.integrated, Domain.Generation.placement, Domain.Generation.scenario, Fixtures, Tests, Tooling |
| Tests | tests/corridorGenerationOracle.test.ts, tests/dungeonGraph.test.ts, tests/dungeonGraphOracle.test.ts, tests/encounterGenerationOracle.test.ts, tests/roomComposition.test.ts, tests/roomCompositionProperties.test.ts, tests/roomCompositionSearch.test.ts, tests/roomCompositionValidation.test.ts, tests/roomPlacementOracle.test.ts |
| Change Risks | 診断順・乱数・memo・backtrack |

最大ファイル: [src/model/generation/composition/feasibility.ts](../../src/model/generation/composition/feasibility.ts)（336 physical LOC）。大きさだけで分割を推奨するものではありません。

## Domain.Generation.graph

Path: `src/model/generation/graph/`。files 13 / SLOC 1979。

| 項目 | 内容 |
|---|---|
| 責務 | 論理Graph、潜在辺・次数・通常連結・matching |
| Public API / 読むSymbol | generateDungeonGraph, canMatchDistinctRequirements |
| Input → Output | Composition → DungeonGraphPlan |
| Side Effects | 局所乱数・Work |
| Invariants | 異なるport容量、通常連結、必須隣接 |
| Dependencies | Domain.Generation.composition, Domain.Generation.input, Domain.Models, Domain.Random |
| Dependents | Domain.Generation.corridors, Domain.Generation.encounters, Domain.Generation.factions, Domain.Generation.integrated, Domain.Generation.placement, Domain.Generation.scenario, Fixtures, Tests, Tooling |
| Tests | tests/corridorGenerationOracle.test.ts, tests/dungeonGraph.test.ts, tests/dungeonGraphOracle.test.ts, tests/roomPlacementConnectors.test.ts, tests/roomPlacementOracle.test.ts |
| Change Risks | 物理配置の入力・候補順・同点規則 |

最大ファイル: [src/model/generation/graph/generator.ts](../../src/model/generation/graph/generator.ts)（411 physical LOC）。大きさだけで分割を推奨するものではありません。

## Domain.Generation.placement

Path: `src/model/generation/placement/`。files 13 / SLOC 2366。

| 項目 | 内容 |
|---|---|
| 責務 | 実セルの配置、Piece回転、clearanceとport domain |
| Public API / 読むSymbol | generateRoomPlacement, validateRoomPlacementPlan |
| Input → Output | Composition/Graph → RoomPlacementPlan |
| Side Effects | 局所乱数・探索状態・Work |
| Invariants | 占有・境界・clearance・接続可能性 |
| Dependencies | Domain.Generation.composition, Domain.Generation.graph, Domain.Generation.input, Domain.Models, Domain.Random, Geometry.Routing, Utilities |
| Dependents | Domain.Generation.corridors, Domain.Generation.encounters, Domain.Generation.factions, Domain.Generation.integrated, Domain.Generation.scenario, Fixtures, Tests, Tooling |
| Tests | tests/corridorGenerationOracle.test.ts, tests/roomPlacement.test.ts, tests/roomPlacementConnectors.test.ts, tests/roomPlacementGeometry.test.ts, tests/roomPlacementOracle.test.ts |
| Change Risks | map bounds/回転/列挙順、通路への波及 |

最大ファイル: [src/model/generation/placement/generator.ts](../../src/model/generation/placement/generator.ts)（302 physical LOC）。大きさだけで分割を推奨するものではありません。

## Domain.Generation.corridors

Path: `src/model/generation/corridors/`。files 13 / SLOC 2233。

| 項目 | 内容 |
|---|---|
| 責務 | 確定経路、共有Network、物理接続を探索・検証 |
| Public API / 読むSymbol | generateCorridors, validateCorridorPlan |
| Input → Output | 配置までのPlan → CorridorPlan |
| Side Effects | 局所乱数・bounded A*・Work |
| Invariants | port使用、障害物、長さ、mask、secret |
| Dependencies | Domain.Generation.composition, Domain.Generation.graph, Domain.Generation.input, Domain.Generation.placement, Domain.Random, Geometry.Routing, Utilities |
| Dependents | Domain.Generation.encounters, Domain.Generation.factions, Domain.Generation.integrated, Domain.Generation.scenario, Fixtures, Tests, Tooling |
| Tests | tests/corridorGeneration.test.ts, tests/corridorGenerationCore.test.ts, tests/corridorGenerationOracle.test.ts, tests/encounterGenerationValidation.test.ts, tests/factionGenerationExtra.test.ts, tests/factionGenerationOracle.test.ts |
| Change Risks | 合流/公開除去、固定経路、方向順 |

最大ファイル: [src/model/generation/corridors/network.ts](../../src/model/generation/corridors/network.ts)（337 physical LOC）。大きさだけで分割を推奨するものではありません。

## Domain.Generation.factions

Path: `src/model/generation/factions/`。files 9 / SLOC 1936。

| 項目 | 内容 |
|---|---|
| 責務 | 勢力・支配seed・通常物理距離・領域拡張 |
| Public API / 読むSymbol | generateFactionTerritories, validateFactionTerritoryPlan |
| Input → Output | 通路までのPlan → FactionTerritoryPlan |
| Side Effects | 局所乱数・repair・Work |
| Invariants | 資格、別seed、control完全性、unknown relation |
| Dependencies | Domain.Generation.composition, Domain.Generation.corridors, Domain.Generation.graph, Domain.Generation.input, Domain.Generation.placement, Domain.Models, Domain.Random |
| Dependents | Domain.Generation.encounters, Domain.Generation.integrated, Domain.Generation.scenario, Fixtures, Tests, Tooling |
| Tests | tests/encounterGenerationOracle.test.ts, tests/encounterGenerationValidation.test.ts, tests/factionGeneration.test.ts, tests/factionGenerationExtra.test.ts, tests/factionGenerationOracle.test.ts, tests/scenarioOracle.test.ts, tests/scenarioValidation.test.ts |
| Change Risks | 支配と所属、secret距離、soft連結 |

最大ファイル: [src/model/generation/factions/search.ts](../../src/model/generation/factions/search.ts)（486 physical LOC）。大きさだけで分割を推奨するものではありません。

## Domain.Generation.encounters

Path: `src/model/generation/encounters/`。files 9 / SLOC 2471。

| 項目 | 内容 |
|---|---|
| 責務 | 必須Content、Encounter Role割当、optional Entity |
| Public API / 読むSymbol | generateEncountersAndEntities, validateEncounterEntityPlan |
| Input → Output | FactionまでのPlan → EncounterEntityPlan |
| Side Effects | 局所乱数・探索・Work |
| Invariants | Origin、Role、Group/数量、容量、Snapshot |
| Dependencies | Domain.Generation.composition, Domain.Generation.corridors, Domain.Generation.factions, Domain.Generation.graph, Domain.Generation.input, Domain.Generation.placement, Domain.Models, Domain.Random |
| Dependents | Domain.Generation.integrated, Domain.Generation.scenario, Fixtures, Tests, Tooling |
| Tests | tests/encounterGeneration.test.ts, tests/encounterGenerationOracle.test.ts, tests/encounterGenerationValidation.test.ts, tests/scenarioOracle.test.ts, tests/scenarioValidation.test.ts |
| Change Risks | 異なる由来を同一Groupへまとめない |

最大ファイル: [src/model/generation/encounters/search.ts](../../src/model/generation/encounters/search.ts)（671 physical LOC）。大きさだけで分割を推奨するものではありません。

## Domain.Generation.scenario

Path: `src/model/generation/scenario/`。files 12 / SLOC 3239。

| 項目 | 内容 |
|---|---|
| 責務 | 既存事実を使う目的・手掛かり・条件・独立公開文書 |
| Public API / 読むSymbol | composeScenario, buildPlayerBriefingProjection |
| Input → Output | EntityまでのPlan → ScenarioPlan / Markdown |
| Side Effects | 局所乱数・Work、外部文章生成なし |
| Invariants | 通常到達性、条件DAG、GM提案と事実、公開説明 |
| Dependencies | Domain.Generation.composition, Domain.Generation.corridors, Domain.Generation.encounters, Domain.Generation.factions, Domain.Generation.graph, Domain.Generation.input, Domain.Generation.placement, Domain.Models, Domain.Random |
| Dependents | Application, Domain.Generation.integrated, Fixtures, Presentation, Tests, Tooling |
| Tests | tests/integratedRouting.test.ts, tests/scenarioComposition.test.ts, tests/scenarioOracle.test.ts, tests/scenarioPrivacy.test.ts, tests/scenarioValidation.test.ts |
| Change Risks | 条件・Template・Markdown・Player分離 |

最大ファイル: [src/model/generation/scenario/validation.ts](../../src/model/generation/scenario/validation.ts)（502 physical LOC）。大きさだけで分割を推奨するものではありません。

## Domain.Generation.integrated

Path: `src/model/generation/integrated/`。files 10 / SLOC 1284。

| 項目 | 内容 |
|---|---|
| 責務 | 順序制御、prefix Checkpoint、局所/総予算、再試行 |
| Public API / 読むSymbol | generateDungeon, validateIntegratedDungeonPlan |
| Input → Output | Context → IntegratedDungeonPlan / Report |
| Side Effects | 凍結Plan/Report、進捗observer |
| Invariants | Identity、版、attempt、検証済みprefix |
| Dependencies | Domain.Generation.composition, Domain.Generation.corridors, Domain.Generation.encounters, Domain.Generation.factions, Domain.Generation.graph, Domain.Generation.input, Domain.Generation.placement, Domain.Generation.scenario, Domain.Random |
| Dependents | Application, Fixtures, Generation.State, Presentation, Tests, Tooling, Worker |
| Tests | tests/integratedAssembly.test.ts, tests/integratedControl.test.ts, tests/integratedRouting.test.ts, tests/integratedSmoke.test.ts |
| Change Risks | Work、retry、無効化範囲、成功率の分母 |

最大ファイル: [src/model/generation/integrated/validation.ts](../../src/model/generation/integrated/validation.ts)（210 physical LOC）。大きさだけで分割を推奨するものではありません。

## Application

Path: `src/application/generation/`。files 11 / SLOC 1385。

| 項目 | 内容 |
|---|---|
| 責務 | 入出力準備、Assembly、ID Mapping、候補復元、新規Apply |
| Public API / 読むSymbol | prepareGeneration, generateDungeonCandidate, applyGeneratedDungeon |
| Input → Output | request/Recipe/candidate → prepared/result/save result |
| Side Effects | reader/repository port呼出し、UUID/clock注入 |
| Invariants | Plan/Document意味比較、能力復元、create-only |
| Dependencies | Domain.Generation.input, Domain.Generation.integrated, Domain.Generation.scenario, Domain.Models, Geometry.Routing, Utilities |
| Dependents | E2E, Fixtures, Generation.State, Presentation, Tests, Tooling, Worker |
| Tests | tests/generationPersistence.test.ts, tests/generationWorker.test.ts, tests/integratedAssembly.test.ts, tests/integratedPersistence.test.ts, tests/integratedRetryRegression.test.ts, tests/integratedRouting.test.ts |
| Change Risks | 保存と生成を分離、schema/参照を保護 |

最大ファイル: [src/application/generation/generationService.ts](../../src/application/generation/generationService.ts)（309 physical LOC）。大きさだけで分割を推奨するものではありません。

## Repository

Path: `src/repository/`。files 10 / SLOC 458。

| 項目 | 内容 |
|---|---|
| 責務 | DocumentとLibraryの保存、読み取り・競合・参照確認 |
| Public API / 読むSymbol | dungeonRepository, createDefinitionRepository, createGenerationInputReader |
| Input → Output | model / request → stored model / snapshot |
| Side Effects | IndexedDB transaction / 通知 |
| Invariants | CAS、create-only、部分Markdown、import atomicity |
| Dependencies | Database, Domain.Generation.input, Domain.Models, Editor.Support, Generation.Support, Library.Support, Utilities |
| Dependents | Presentation, Tests, Tooling |
| Tests | tests/connections.test.ts, tests/contentEditor.test.ts, tests/contentLibrary.test.ts, tests/corridorNetwork.test.ts, tests/corridors.test.ts, tests/dungeonValidation.test.ts, tests/encounterState.test.ts, tests/encounterUi.test.ts, tests/entities.test.ts, tests/entityPublishing.test.ts |
| Change Risks | 通常Documentのstale構造保存はAUDIT-001 |

最大ファイル: [src/repository/generationInputReader.ts](../../src/repository/generationInputReader.ts)（101 physical LOC）。大きさだけで分割を推奨するものではありません。

## Database

Path: `src/db/`。files 2 / SLOC 40。

| 項目 | 内容 |
|---|---|
| 責務 | Dexie Table/Indexとversion定義 |
| Public API / 読むSymbol | DungeonDB, db |
| Input → Output | persisted rows → indexed tables |
| Side Effects | ブラウザIndexedDB |
| Invariants | DB v7のtable契約。参照制約はDomain側 |
| Dependencies | Domain.Generation.input, Domain.Models |
| Dependents | Presentation, Repository, Tests, Tooling |
| Tests | tests/connections.test.ts, tests/contentEditor.test.ts, tests/contentLibrary.test.ts, tests/contentMigration.test.ts, tests/corridorNetwork.test.ts, tests/corridors.test.ts, tests/dungeonValidation.test.ts, tests/encounterState.test.ts, tests/encounterUi.test.ts, tests/entities.test.ts |
| Change Risks | table migrationとDocument schemaを分ける |

最大ファイル: [src/db/db.ts](../../src/db/db.ts)（42 physical LOC）。大きさだけで分割を推奨するものではありません。

## Editor.State

Path: `src/store/`。files 2 / SLOC 363。

| 項目 | 内容 |
|---|---|
| 責務 | 手動編集のDocument、選択、履歴、表示、複合操作 |
| Public API / 読むSymbol | useDungeonStore |
| Input → Output | UI action → Document / history / view |
| Side Effects | Zustand通知、Domain command |
| Invariants | 履歴50、参照削除整合、保存を勝手に実行しない |
| Dependencies | Domain.Models, Editor.Support |
| Dependents | Presentation, Tests, Tooling |
| Tests | tests/connections.test.ts, tests/contentLibrary.test.ts, tests/corridorNetwork.test.ts, tests/corridors.test.ts, tests/dungeonCommands.test.ts, tests/dungeonValidation.test.ts, tests/encounterState.test.ts, tests/encounterUi.test.ts, tests/entities.test.ts, tests/entityUi.test.ts |
| Change Risks | Undoとmetadata/viewの責務 |

最大ファイル: [src/store/dungeonStore.ts](../../src/store/dungeonStore.ts)（432 physical LOC）。大きさだけで分割を推奨するものではありません。

## Generation.State

Path: `src/generation/workspace/`。files 3 / SLOC 673。

| 項目 | 内容 |
|---|---|
| 責務 | Draft/Recipe/Job/Candidate/Applyと公開Preview model |
| Public API / 読むSymbol | createGenerationWorkspace, buildGenerationPreview |
| Input → Output | user action / worker result → job and preview |
| Side Effects | Worker/Repositoryは注入、UI用SVG組立 |
| Invariants | 候補2、履歴20、revision、Player独立、Editor非変更 |
| Dependencies | Application, Domain.Generation.input, Domain.Generation.integrated, Domain.Random, Editor.Support, Generation.Support, Library.Support, Publication, Utilities, Worker |
| Dependents | Presentation, Tests |
| Tests | tests/generationWorkspaceStore.test.ts, tests/generationWorkspaceUi.test.ts |
| Change Risks | stale応答と保存中の固定、全Store購読 |

最大ファイル: [src/generation/workspace/store.ts](../../src/generation/workspace/store.ts)（444 physical LOC）。大きさだけで分割を推奨するものではありません。

## Worker

Path: `src/generation/worker/`。files 4 / SLOC 426。

| 項目 | 内容 |
|---|---|
| 責務 | versioned protocolとWorkerの起動・実行・終了 |
| Public API / 読むSymbol | runGenerationWorker, createGenerationWorkerHandler |
| Input → Output | Recipe → progress / typed result |
| Side Effects | Worker postMessage/terminate、Application実行 |
| Invariants | jobId、ready順、通信形、誤Recipe/改変拒否 |
| Dependencies | Application, Domain.Generation.input, Domain.Generation.integrated |
| Dependents | Fixtures, Generation.State, Tests |
| Tests | tests/generationWorker.test.ts, tests/generationWorkspaceStore.test.ts |
| Change Risks | キャンセル、Main復元負荷、Envelope容量 |

最大ファイル: [src/generation/worker/client.ts](../../src/generation/worker/client.ts)（222 physical LOC）。大きさだけで分割を推奨するものではありません。

## Geometry.Routing

Path: `src/editor/connectors/`。files 15 / SLOC 768。

| 項目 | 内容 |
|---|---|
| 責務 | 座標・routing・占有・共有セル・SVG形状の純粋処理 |
| Public API / 読むSymbol | createConnectionSceneResolver, aStarRoute, cellShapes |
| Input → Output | Room/Connection → route / Scene / Network / shapes |
| Side Effects | 局所cache・探索observer。DOMなし |
| Invariants | 実セル・方向mask・共有・secret・固定経路 |
| Dependencies | Domain.Models, Editor.Support, Utilities |
| Dependents | Application, Domain.Generation.corridors, Domain.Generation.placement, Fixtures, Presentation, Publication, Tests, Tooling |
| Tests | tests/connections.test.ts, tests/corridorGenerationCore.test.ts, tests/corridorNetwork.test.ts, tests/corridors.test.ts, tests/dungeonCommands.test.ts, tests/encounterState.test.ts, tests/entities.test.ts, tests/factionState.test.ts, tests/integratedAssembly.test.ts, tests/integratedRouting.test.ts |
| Change Risks | Domainからも利用するためディレクトリ名でUIと誤認しない |

最大ファイル: [src/editor/connectors/routing/aStarRouter.ts](../../src/editor/connectors/routing/aStarRouter.ts)（163 physical LOC）。大きさだけで分割を推奨するものではありません。

## Utilities

Path: `src/utils/`。files 3 / SLOC 181。

| 項目 | 内容 |
|---|---|
| 責務 | 幾何変換とProject JSON境界 |
| Public API / 読むSymbol | getWorldCells, getWorldConnectors, buildExportEnvelope, parseDungeonJson |
| Input → Output | model / raw JSON → geometry / validated envelope |
| Side Effects | JSON downloadでDOM/Blobを使用する関数あり |
| Invariants | 旧版Import、20 MiB、全体検証 |
| Dependencies | Domain.Models, Library.Support |
| Dependents | Application, Domain.Generation.composition, Domain.Generation.corridors, Domain.Generation.input, Domain.Generation.placement, Domain.Models, Editor.Support, Generation.State, Generation.Support, Geometry.Routing, Library.Support, Presentation, Publication, Repository, Tests, Tooling |
| Tests | tests/connections.test.ts, tests/contentEditor.test.ts, tests/contentLibrary.test.ts, tests/corridorNetwork.test.ts, tests/corridors.test.ts, tests/dungeonValidation.test.ts, tests/encounterPublishing.test.ts, tests/encounterState.test.ts, tests/entities.test.ts, tests/entityPublishing.test.ts |
| Change Risks | 全utilsを純粋Domainモジュールと一括扱いしない |

最大ファイル: [src/utils/geometry.ts](../../src/utils/geometry.ts)（136 physical LOC）。大きさだけで分割を推奨するものではありません。

## Editor.Support

Path: `src/editor/ (connectors以外)`。files 11 / SLOC 262。

| 項目 | 内容 |
|---|---|
| 責務 | Piece定義/参照、Markdown、部屋label、window起動支援 |
| Public API / 読むSymbol | normalizePiece, openEditorWindow, renderMarkdownToHtml |
| Input → Output | definition / document / text → normalized/HTML/window |
| Side Effects | BroadcastChannel、DOM/Window、一部は純粋 |
| Invariants | 削除参照、sanitize、同じ窓のfocus |
| Dependencies | Domain.Models, Utilities |
| Dependents | Domain.Generation.input, Domain.Models, Editor.State, Generation.State, Geometry.Routing, Presentation, Publication, Repository, Tests |
| Tests | tests/package.test.ts, tests/pieceEditor.test.ts, tests/publishing.test.ts, tests/roomInformation.test.ts, tests/roomPlacementGeometry.test.ts, tests/roomThemeState.test.ts, tests/scenarioGuide.test.ts, tests/scenarioPrivacy.test.ts, tests/themePersistence.test.ts, tests/themeUi.test.ts |
| Change Risks | moduleごとの副作用を区別。Window registryはAUDIT-014 |

最大ファイル: [src/editor/pieces/pieceDefinition.ts](../../src/editor/pieces/pieceDefinition.ts)（97 physical LOC）。大きさだけで分割を推奨するものではありません。

## Library.Support

Path: `src/content / themes / factions / encounters`。files 18 / SLOC 372。

| 項目 | 内容 |
|---|---|
| 責務 | 各LibraryのForm/JSON/検索/通知、勢力描画projection |
| Public API / 読むSymbol | checked import helpers, form conversions, buildFactionOverlay |
| Input → Output | draft / JSON / Document → validated form/guide |
| Side Effects | 一部BroadcastChannel通知 |
| Invariants | DefinitionとInstance、snapshot、公開範囲 |
| Dependencies | Domain.Models, Utilities |
| Dependents | Domain.Generation.input, Generation.State, Generation.Support, Presentation, Publication, Repository, Tests, Utilities |
| Tests | tests/contentEditor.test.ts, tests/contentLibrary.test.ts, tests/encounterModel.test.ts, tests/encounterUi.test.ts, tests/factionModel.test.ts, tests/factionPublishing.test.ts, tests/factionUi.test.ts, tests/generationUi.test.ts, tests/roomThemeModel.test.ts, tests/roomThemeUi.test.ts |
| Change Risks | 既存共通Repository/Editorを再利用 |

最大ファイル: [src/content/contentJson.ts](../../src/content/contentJson.ts)（54 physical LOC）。大きさだけで分割を推奨するものではありません。

## Generation.Support

Path: `src/generation/ (worker/workspace以外)`。files 3 / SLOC 184。

| 項目 | 内容 |
|---|---|
| 責務 | Profile FormとJSON、更新通知 |
| Public API / 読むSymbol | fromProfileForm, patchProfileForm, buildProfileExport |
| Input → Output | form / JSON → Profile draft / envelope |
| Side Effects | Profile library更新通知 |
| Invariants | Basic/Advanced一Draft、数値文字列の厳密変換 |
| Dependencies | Domain.Generation.input, Library.Support, Utilities |
| Dependents | Generation.State, Presentation, Repository, Tests |
| Tests | tests/generationProfile.test.ts, tests/generationUi.test.ts, tests/generationWorkspaceStore.test.ts |
| Change Risks | 未保存Profileと固定Recipeを混ぜない |

最大ファイル: [src/generation/profileForm.ts](../../src/generation/profileForm.ts)（107 physical LOC）。大きさだけで分割を推奨するものではありません。

## Publication

Path: `src/publishing/`。files 31 / SLOC 1787。

| 項目 | 内容 |
|---|---|
| 責務 | audience抽出、SVG/PNG/HTML/印刷/Sheet/ZIP |
| Public API / 読むSymbol | createPublicationSession, buildPublishDocument, buildPackage |
| Input → Output | snapshot / profile → public or GM artifacts |
| Side Effects | Blob、圧縮、印刷/ダウンロード境界あり |
| Invariants | Player情報除去、同一Snapshot、数量/容量 |
| Dependencies | Domain.Models, Editor.Support, Geometry.Routing, Library.Support, Presentation, Utilities |
| Dependents | Fixtures, Generation.State, Presentation, Tests, Tooling |
| Tests | tests/contentEditor.test.ts, tests/encounterGenerationValidation.test.ts, tests/encounterPublishing.test.ts, tests/entities.test.ts, tests/entityPublishing.test.ts, tests/factionPublishing.test.ts, tests/integratedPrivacy.test.ts, tests/integratedScenario.test.ts, tests/package.test.ts, tests/pieceSheet.test.ts |
| Change Risks | 安全Projectionとrender cache、全出力互換 |

最大ファイル: [src/publishing/pieceSheet/inventory.ts](../../src/publishing/pieceSheet/inventory.ts)（148 physical LOC）。大きさだけで分割を推奨するものではありません。

## Presentation

Path: `src/components/`。files 99 / SLOC 8190。

| 項目 | 内容 |
|---|---|
| 責務 | Editor・管理・出版・Markdown・生成のReact画面 |
| Public API / 読むSymbol | Editor, GenerationWorkspace, GenerationMap, library windows |
| Input → Output | UI props/state → DOM/SVG / actions |
| Side Effects | React/effects/DOM/events/具体Repository |
| Invariants | 読取専用Preview、入力保護、操作・cleanup |
| Dependencies | Application, Database, Domain.Generation.input, Domain.Generation.integrated, Domain.Generation.scenario, Domain.Models, Domain.Random, Editor.State, Editor.Support, Generation.State, Generation.Support, Geometry.Routing, Library.Support, Publication, Repository, Utilities |
| Dependents | E2E, Presentation.Entry, Publication, Tests |
| Tests | tests/contentEditor.test.ts, tests/corridorNetwork.test.ts, tests/corridors.test.ts, tests/encounterUi.test.ts, tests/entityUi.test.ts, tests/factionUi.test.ts, tests/generationUi.test.ts, tests/generationWorkspaceUi.test.ts, tests/pieceSheetPreview.test.ts, tests/publicationUi.test.ts |
| Change Risks | cohesiveなUI単位とselector、responsive style |

最大ファイル: [src/components/generation/workspace/GenerationWorkspace.tsx](../../src/components/generation/workspace/GenerationWorkspace.tsx)（541 physical LOC）。大きさだけで分割を推奨するものではありません。

## 製品外の配置

`tests/`はNode Unit/Integration/Oracle、`tests/fixtures/`は入力・reference helper、`e2e/`はPlaywrightと別buildのPreview harness、`scripts/`はsmoke/benchmark/監査CLI、`docs/`はユーザー・実装・監査資料です。ルートのpackage/lock/tsconfig/vite/playwright/index.htmlは実行・build条件を定義します。`public/`と`src/assets/`はstatic assetで、利用候補の精査は別です。

詳細なファイル索引は[metrics.json](../../reports/audit/metrics.json)、Public export構文索引は[symbols.json](../../reports/audit/symbols.json)。型参照・テストからの依存も含むため、依存数は利用画面の数ではありません。読解順は[Change Guide](change-guide.md)、全体像は[Architecture Index](README.md)。

## 品質基盤の開発用ディレクトリ

Phase 3.5-02で追加した`scripts/quality`はTool実行・正規化・比較・文書検証、`tools/quality/configs`はプロジェクト設定、`tools/quality/fixtures`は隔離した検出用の正例/負例です。`.github/workflows`と`docs/adr`が継続運用を支えます。上記のProduction分類と基準数値へ混入させません。[品質基盤の案内](../development/quality/README.md)を参照してください。

## Phase 3.5-03の保存関連追加

上記の数量は旧監査commitの値です。今回の差分数量は[検証結果](../audits/phase-3.5/lost-update-results.md)を参照してください。

| Module | 現行の責務・入口 | 検証 |
|---|---|---|
| Repository / Database | dungeonPersistenceの契約、createDungeonRepositoryの原子的CAS、dungeonEventsのMetadata通知、DungeonDB v8の移行 | dungeonConcurrency / dungeonMigration / integratedPersistence |
| Application / Editor.Support | createEditingSessionのsingle flight・epoch・追加編集保護、mainPersistenceのStore接続 | editingSession / dungeonSaveUi |
| Presentation | PersistenceNoticeとSavedDungeonPreview、MenuBar/Markdownの再読込・退避、useDungeonChangesとbeforeunload | dungeonSaveUi / e2e persistence |

[契約と依存方向](document-persistence.md)に従い、DomainやWorkerへ永続化実装を追加しません。

## Phase 3.5-04のDomain内部構造

数量は[Before/After](../audits/phase-3.5/domain-refactor-results.md)へ分離し、上の旧監査数値を上書きしません。

| Module | 現行責務・入口 | 検証 |
|---|---|---|
| Generation preflight facade | `preflightGeneration`と互換type export、段階の順序と最終凍結 | generationPreflight / generationRecipe / Characterization |
| preflight内部module | 材料、部屋候補、重み参照、必要条件、Faction/Encounter候補、診断 | 20ケースの全出力・順序・参照・入力不変、105 Golden |
| Encounter validation facade | 既存public validation、サイズ/正規化、順序付き検査と最終再計算 | 既存不正Plan/独立Oracle、公開Validator |
| validation内部module | 索引、Encounter、Entity、Origin、抽選、Entry網羅性。検索側へ新しい共通判定を提供しない | 30ケースの最初のError・全Work・予算/中断/サイズ |

まず[検証の読解順序](generation/ordered-validation.md)を読み、対象の責務だけへ進んでください。巨大な全Domain Contextや汎用Base Classは追加していません。

## Phase 3.5-05のApplication・Repository境界

| Module | 現行責務・owner | 検証 |
|---|---|---|
| Application generationService / assemblyReport | Serviceが実行・能力・失敗診断を所有、helperはcloneしたReportの工程と会計を作る。Budgetの消費/DB操作なし | applicationRefactorCharacterization / integratedAssembly / 105 Golden |
| Repository dungeonRepository / mainEditorSnapshot | CASの原子性と通知はRepository、最新行を使う純粋な旧Editor入力補完はadapter。呼出位置は同じtransaction内 | Characterization10 / dungeonConcurrency / migration / 実IndexedDB |
| Application editingSession / Validator state views | session metadataと完了phaseをreadonlyで渡す。Origin ownerのMap/Setは書込可能 | applicationOwnershipの正負fixture / editingSession / 既存50 Characterization |
| Quality complexityMetrics / Skill | 既存Tool結果のscope集計、Adjustedと境界比較。意味的Lineageは自動化しない | quality:test / 初期Skillの適用・再現 |

[Use Caseと状態所有権](application-persistence.md#phase-35-05のuse-caseと境界)、[ADR-0021](../adr/0021-readonly-state-ownership.md)を入口とし、上の旧監査数量を現行値へ上書きしない。

Phase 3.5-06の生成画面は、[GenerationJobControls](../../src/components/generation/workspace/GenerationJobControls.tsx)がRecipeと生成操作、内部GenerationProgressがWork表示、GenerationWorkspaceが候補と保存を担当します。同名popupの再利用とclosed掃除は[editorWindows](../../src/editor/editorWindows.ts)です。[購読・状態・リソース台帳](react-state-worker.md)を参照してください。
