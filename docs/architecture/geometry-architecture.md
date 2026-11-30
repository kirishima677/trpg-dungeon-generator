# Geometryと通路描画

対象: 現行TRPG Dungeon Editor。調査基準: `211d221`（2026-11-30）。以下はAs-Isです。改善案は[監査Finding](../audits/phase-3.5/findings.md)へ分離します。

座標は整数セル座標です。描画時だけ`editor/grid.ts#GRID_SIZE`を掛け、SVGの画面座標へ変換します。部屋形状の実体は床セル集合で、Bounding Boxは補助情報です。L字の空き領域を壁や床として埋めません。

`utils/geometry.ts#rotateCell`は原点周りの0/90/180/270度回転です。90度は`(x,y) → (-y,x)`。`getWorldCells`は回転後の最小x/yを引き、`room.position`が回転形状の左上になるよう平行移動します。Connectorも同じoffsetで移し、向きは方位順序を回転します。コード中の「centre offset」というコメントより、実際のmin offset計算を優先してください。

```mermaid
flowchart TD
  Cells["Piece local cells + rotation"] --> World["World occupied cells / connectors"]
  World --> Occupancy["OccupancyGrid / clearance"]
  Connection["Logical Connection"] --> Fixed["Valid fixedRoute ?"]
  Fixed -->|yes| Route["Fixed path / direct"]
  Fixed -->|no| Router["Orthogonal / obstacle avoiding / bounded A-star"]
  Occupancy --> Router --> Route
  Route --> Scene["Connection Scene"] --> Network["Merged physical CorridorNetwork"]
  Network --> Shapes["cellShapes floors / grid / walls"] --> SVG["SVG renderers"]
```

| 領域 | 実装・責務 | 保護する意味 |
|---|---|---|
| 回転・座標 | `utils/geometry.ts` | 実セルとConnectorの同一変換。Boxだけで衝突判定しない |
| 衝突・間隔 | `editor/collision/collisionDetection.ts`, `generation/placement/occupancy.ts` | 床の重複とマンハッタンclearanceを区別 |
| 手動Router | `editor/connectors/routing/connectionRouter.ts`, `aStarRouter.ts` | 方向・障害物・有限探索。手動編集で無効になった固定経路には通常Routerが利用される |
| 生成Router | `model/generation/corridors/paths.ts`, `state.ts` | Connector候補・共有可否・経路候補を探索し、確定cells/directをPlanへ保存 |
| Network | `corridor/corridorNetwork.ts`, `generation/corridors/network.ts` | 方向mask、sourceConnectionIds、共有セル、交差、秘密レイヤーを扱う |
| Geometry Cache | `corridor/connectionScene.ts#createConnectionSceneResolver` | 接続と部屋の物理状態に基づく。metadataだけの変更で再探索しない |
| Floor/Grid/Wall | `corridor/cellShapes.ts` | 床→内部グリッド→外周壁。共有セルや境界の重複を抑制 |
| 出版・生成Preview | `publishing/publishMapGeometry.ts`, `PublishMapRenderer.tsx` | 既存SceneとcellShapesを利用。選択強調は編集や物理壁ではない |

方向maskの4方位は`corridor/directions.ts`を唯一の値として参照します。secretは見た目の破線だけではなく、公開前の接続除去とNetworkのレイヤー分離も必要です。検証時の物理再構築はPlanの方向・合流・実占有を照合するために残し、単純な共通化で同じ誤りを追認する検査にしません。

A*はグリッド状態と方向を探索し、heapと探索上限で管理します。一般の上界を無制限の地図へ外挿しません。生成側は候補順・再開始・Work予算でも制限されるため、有限探索失敗は不存在証明ではありません。

主要コード: [geometry](../../src/utils/geometry.ts)、[aStarRouter](../../src/editor/connectors/routing/aStarRouter.ts)、[connectionScene](../../src/editor/connectors/corridor/connectionScene.ts)、[cellShapes](../../src/editor/connectors/corridor/cellShapes.ts)。検証: [integratedRouting](../../tests/integratedRouting.test.ts)、[corridorGenerationOracle](../../tests/corridorGenerationOracle.test.ts)、[既存通路解説](../generation/corridor-generation.md)。

関連: [全体索引](README.md) / [変更ガイド](change-guide.md)。制約: 将来のサーバー、Tauri、プラグインは実装済みとして扱いません。
