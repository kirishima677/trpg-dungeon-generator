# Domain Modelと参照関係

対象: 現行TRPG Dungeon Editor。調査基準: `211d221`（2026-11-30）。基本モデルは同基準、Preflight/Validatorの内部構造はPhase 3.5-04（2026-12-01）で更新。[検証の読解順序](generation/ordered-validation.md)を参照します。

Definitionは再利用する素材、Instanceは一つのダンジョン内の配置・状態、Snapshotは利用時点の定義の独立コピー、Planは生成途中の決定的な結果です。同じ文字列型のIDでも用途は違います。Room番号は表示用であり、内部参照キーではありません。

| Model | 定義場所・主要Symbol | 所有・役割・検証 |
|---|---|---|
| DungeonDocument | `model/types.ts` / `DungeonDocument` | rooms、connections、entities、factions、relations、assignments、encounters、theme、markdownを所有。`assertDungeonDocument`が全体参照を検査 |
| Piece / Connector | `model/types.ts`, `editor/pieces/pieceDefinition.ts` | 床の実セルと局所接続口。`normalizePiece`等の定義検証を使用 |
| PlacedRoom | `model/types.ts`, `dungeonFactory.ts#createPlacedRoom` | Piece Snapshot、配置、回転、RoomInformation、任意RoomThemeを保持 |
| Connection | `model/types.ts`, `connections.ts` | Room/Connector Instance参照。任意`fixedRoute`は生成済み経路を保持 |
| CorridorNetwork | `editor/connectors/corridor/corridorNetwork.ts` | 実経路から導く物理セルと方向mask。永続化されたRoomとは別 |
| DungeonTheme / RoomTheme | `model/dungeonTheme.ts`, `roomTheme.ts` | 素材選択・用途・必須Content。Document/Roomのassignmentはsource IDとSnapshotを保持 |
| ContentDefinition / EntityInstance | `content.ts`, `entity.ts` | EntityはroomId、contentSnapshot、quantity、visibility、Origin、任意factionIdを持つ |
| FactionDefinition / FactionInstance | `faction.ts`, `factionState.ts` | Definitionとダンジョン内勢力の状態・公開名称を分離 |
| FactionRelation / RoomFactionAssignment | `factionState.ts` | 対称な勢力関係とcontrolled/contested/unclaimedの部屋支配。所属Entityとは別 |
| EncounterTemplate / EncounterInstance | `encounter/template.ts`, `encounter/state.ts` | EntryとRoleの定義、実勢力へのBinding、配置時点Snapshot。由来Entityと同じ部屋を参照 |
| GenerationProfile | `generation/profile.ts` | 範囲、重み、探索上限などの保存可能な設定。UI Draftとは別 |
| GenerationRecipe | `generation/recipe.ts` | 正規化Seed、乱数版、Input Snapshot、実効設定、Fingerprint |
| GenerationContext | `generation/context.ts` | Recipeから作る一時的なcatalog index、乱数factory、preflight。保存用データではない |
| GenerationPreflight | `generation/preflight.ts`（公開）、`preflight/types.ts`（型宣言） | 必要条件の診断と順序付き候補。探索成功の保証ではなく、Room/Faction/Encounterの後段入力 |
| IntegratedDungeonPlan / ScenarioPlan | `generation/integrated/types.ts`, `scenario/types.ts` | Stage Planの連鎖、attempt、統計、構造化されたシナリオ参照 |
| GeneratedDungeonCandidate | `application/generation/generationService.ts` | 検証済みPlan・Document・Mapping・Scenario・Reportを保持し、明示Applyへ渡す |
| PublishDocument / PublishSnapshot | `publishing/publishDocumentBuilder.ts`, `snapshotChannel.ts` | PublishSnapshotはGMの全Documentを別窓へ渡す内部envelope。PublishDocumentはaudience抽出後のデータで、両者を同じ公開安全性とはみなさない |

```mermaid
classDiagram
  DungeonDocument "1" *-- "many" PlacedRoom
  DungeonDocument "1" *-- "many" Connection
  DungeonDocument "1" *-- "many" FactionInstance
  DungeonDocument "1" *-- "many" EncounterInstance
  DungeonDocument "1" *-- "many" EntityInstance
  PlacedRoom --> Piece : snapshot
  PlacedRoom --> RoomTheme : snapshot
  Piece *-- Connector
  Connection --> PlacedRoom : instance ID
  FactionInstance --> FactionDefinition : snapshot
  RoomFactionAssignment --> PlacedRoom : room ID
  RoomFactionAssignment --> FactionInstance : instance ID
  EntityInstance --> ContentDefinition : snapshot
  EntityInstance --> FactionInstance : membership ID
  EntityInstance --> EncounterInstance : origin ID
  GenerationRecipe --> GenerationProfile : snapshot
  GenerationRecipe --> IntegratedDungeonPlan : input identity
  IntegratedDungeonPlan *-- ScenarioPlan
```

ライブラリを更新・削除しても、配置済みのSnapshotが自動更新される設計ではありません。再適用・更新は各Use Caseを通します。Piece削除にはDocument/Windowの参照確認があります。Library間の条件やDefinition参照はResolverが解決し、IndexedDBの外部キー制約へ委任していません。

不変条件の実コード: [dungeonValidation](../../src/model/dungeonValidation.ts)、[connections](../../src/model/connections.ts)、[factionState](../../src/model/factionState.ts)、[encounter/state](../../src/model/encounter/state.ts)、[entity](../../src/model/entity.ts)。検証: [integratedAssembly](../../tests/integratedAssembly.test.ts)。その他は[テスト索引](test-architecture.md)の実ファイル一覧を優先してください。

関連: [全体索引](README.md) / [変更ガイド](change-guide.md)。制約: 将来のサーバー、Tauri、プラグインは実装済みとして扱いません。
