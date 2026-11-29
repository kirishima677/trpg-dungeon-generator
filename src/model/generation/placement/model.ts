import type { GenerationContext } from "../context";
import type {
  RoomCompositionPlan,
  PlannedPieceCandidate,
} from "../composition/types";
import type { DungeonGraphPlan, GraphVertex, GraphEdge } from "../graph/types";
import {
  normalizeGraphOrder,
  validateGraphUsingModel,
} from "../graph/validation";
import { GraphRun, GraphStop } from "../graph/runtime";
import { prepareGraphInput } from "../graph/input";
import { buildGraphModel } from "../graph/model";
import { canonicalSerialize, compareIds, deepFreeze } from "../canonical";
import { sha256 } from "../../random";
import type { Piece, Rotation } from "../../types";
import {
  getWorldCells,
  getWorldConnectors,
  pieceBounds,
} from "../../../utils/geometry";
import {
  connectorPoint,
  connectorOutsideCell,
} from "../../../editor/connectors/connectionGeometry";
import type {
  GridPoint,
  PlacementWorldConnector,
  GeneratedRoomPlacement,
  MapBounds,
} from "./types";
import { PlacementRun, PlacementStop } from "./runtime";
export interface PreparedPlacementVariant {
  pieceId: string;
  rotation: Rotation;
  cells: GridPoint[];
  w: number;
  h: number;
  connectors: Omit<
    PlacementWorldConnector,
    "roomKey" | "availability" | "blockedByRoomKey"
  >[];
}
export interface PlacementRoomModel {
  vertex: GraphVertex;
  pieces: PlannedPieceCandidate[];
  minimumCells: number;
  incident: GraphEdge[];
}
export interface PlacementModel {
  context: GenerationContext;
  composition: RoomCompositionPlan;
  graph: DungeonGraphPlan;
  compositionIdentity: string;
  graphIdentity: string;
  bounds: MapBounds;
  rooms: PlacementRoomModel[];
  byRoom: Map<string, PlacementRoomModel>;
  variants: Map<string, PreparedPlacementVariant>;
}
export const variantKey = (pieceId: string, rotation: Rotation) =>
  JSON.stringify([pieceId, rotation]);
export function preparePlacementVariant(
  piece: Piece,
  rotation: Rotation,
  connectionTypes: PlacementWorldConnector["connectionTypes"],
  run?: PlacementRun,
): PreparedPlacementVariant {
  const placed = {
    id: "geometry",
    pieceId: piece.id,
    piece,
    position: { x: 0, y: 0 },
    rotation,
  };
  run?.tick(1 + piece.cells.length * 4 + piece.connectors.length * 4);
  if (run) run.metrics.geometryPreparations++;
  const cells = getWorldCells(placed).sort((a, b) => a.y - b.y || a.x - b.x),
    bounds = pieceBounds(piece, rotation);
  const connectors = getWorldConnectors(placed)
    .map((c) => {
      const boundary = connectorPoint(c);
      return {
        id: c.id,
        cell: { ...c.worldPosition },
        boundary,
        outside: connectorOutsideCell({
          position: boundary,
          direction: c.worldDirection,
        }),
        direction: c.worldDirection,
        kind: c.kind,
        width: c.width,
        connectionTypes: [...connectionTypes],
      };
    })
    .sort((a, b) => compareIds(a.id, b.id));
  return deepFreeze({
    pieceId: piece.id,
    rotation,
    cells,
    w: bounds.w,
    h: bounds.h,
    connectors,
  });
}
export function placePreparedVariant(
  variant: PreparedPlacementVariant,
  roomKey: string,
  roomThemeId: string | null,
  x: number,
  y: number,
): GeneratedRoomPlacement {
  const move = (p: GridPoint) => ({ x: p.x + x, y: p.y + y });
  return {
    roomKey,
    roomThemeId,
    pieceId: variant.pieceId,
    rotation: variant.rotation,
    x,
    y,
    bounds: { x, y, w: variant.w, h: variant.h },
    cells: variant.cells.map(move),
    connectors: variant.connectors.map((c) => ({
      ...c,
      roomKey,
      cell: move(c.cell),
      boundary: move(c.boundary),
      outside: move(c.outside),
      connectionTypes: [...c.connectionTypes],
      availability: "free",
    })),
  };
}
export async function preparePlacementModel(
  context: GenerationContext,
  compositionValue: unknown,
  graphValue: unknown,
  run: PlacementRun,
): Promise<PlacementModel> {
  const gr = new GraphRun(context, {
    budget: run.upstreamBudget,
    signal: run.options.signal,
  });
  let composition: RoomCompositionPlan,
    compositionIdentity: string,
    graph: DungeonGraphPlan;
  try {
    const input = await prepareGraphInput(context, compositionValue, gr);
    composition = input.composition;
    compositionIdentity = input.identity;
    graph = normalizeGraphOrder(graphValue);
    const graphModel = buildGraphModel(
        context,
        composition,
        compositionIdentity,
        gr,
      ),
      issue = validateGraphUsingModel(graphModel, graph, gr);
    if (issue)
      throw new PlacementStop("invalid-input", {
        code: "PLACEMENT_INVALID_GRAPH",
        message: issue.message,
        context: issue.context,
      });
  } catch (e) {
    if (e instanceof GraphStop)
      throw new PlacementStop(
        e.status === "cancelled"
          ? "cancelled"
          : e.status === "budget-exceeded"
            ? "budget-exceeded"
            : "invalid-input",
        {
          code:
            e.status === "cancelled"
              ? "PLACEMENT_CANCELLED"
              : e.status === "budget-exceeded"
                ? "PLACEMENT_WORK_BUDGET_EXCEEDED"
                : "PLACEMENT_INVALID_GRAPH",
          message: e.message,
        },
      );
    if (e instanceof PlacementStop) throw e;
    throw new PlacementStop("invalid-input", {
      code: "PLACEMENT_INVALID_GRAPH",
      message: e instanceof Error ? e.message : "上流Planの形式が不正です。",
    });
  } finally {
    run.metrics.upstreamValidationUnits += gr.metrics.workUnits;
  }
  const text = canonicalSerialize(graph);
  run.tick(1 + Math.ceil(text.length / 1024));
  const hash = await sha256(new TextEncoder().encode(text));
  run.tick();
  const graphIdentity = Array.from(hash, (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
  const variants = new Map<string, PreparedPlacementVariant>(),
    rooms: PlacementRoomModel[] = [],
    bounds = {
      width: context.settings.scale.maxMapWidthCells,
      height: context.settings.scale.maxMapHeightCells,
    };
  for (const vertex of graph.vertices) {
    run.tick();
    const pieces = vertex.eligiblePieceCandidates.filter((p) => p.weight > 0);
    if (!pieces.length)
      throw new PlacementStop("proven-impossible", {
        code: "PLACEMENT_NO_ELIGIBLE_PIECE",
        message: "適格なPiece候補がありません。",
        context: { roomKey: vertex.roomKey, scope: "graph" },
      });
    const incident = graph.edges.filter((e) => {
      run.tick();
      return (
        e.sourceRoomKey === vertex.roomKey || e.targetRoomKey === vertex.roomKey
      );
    });
    for (const p of pieces)
      for (const v of p.variants) {
        run.tick();
        const key = variantKey(p.pieceId, v.rotation);
        if (!variants.has(key)) {
          const source = context.catalogs.pieces.get(p.pieceId)!;
          variants.set(
            key,
            preparePlacementVariant(
              source,
              v.rotation,
              v.connectors[0]?.connectionTypes.filter(
                (t) => t === "corridor" || t === "door" || t === "secret",
              ) ?? [],
              run,
            ),
          );
        }
      }
    rooms.push({
      vertex,
      pieces,
      minimumCells: Math.min(...pieces.map((p) => p.occupiedCellCount)),
      incident,
    });
  }
  const minimum = rooms.reduce((n, r) => n + r.minimumCells, 0);
  run.tick(rooms.length);
  if (
    minimum >
    Math.min(
      bounds.width * bounds.height,
      context.settings.scale.maxTotalOccupiedRoomCells ?? Infinity,
    )
  )
    throw new PlacementStop("proven-impossible", {
      code: "PLACEMENT_OCCUPIED_CELL_LIMIT",
      message: "必要最小占有セル数がマップまたは総床セル上限を超えています。",
      context: { scope: "graph", retryRecommendation: "retry-graph" },
    });
  if (
    rooms.length > 1 &&
    context.settings.placement.roomClearanceCells >=
      bounds.width + bounds.height - 2
  )
    throw new PlacementStop("proven-impossible", {
      code: "PLACEMENT_ROOM_CLEARANCE_VIOLATION",
      message: "必要間隔がマップ内で実現できる最大マンハッタン距離以上です。",
      context: {
        scope: "graph",
        retryRecommendation: "change-generation-settings",
      },
    });
  for (const r of rooms) {
    run.tick();
    if (
      !r.pieces.some((p) =>
        p.variants.some((v) => {
          const a = variants.get(variantKey(p.pieceId, v.rotation))!;
          return a.w <= bounds.width && a.h <= bounds.height;
        }),
      )
    )
      throw new PlacementStop("proven-impossible", {
        code: "PLACEMENT_MAP_BOUNDS_EXCEEDED",
        message: "部屋の全候補がマップ領域を超えています。",
        context: { roomKey: r.vertex.roomKey, scope: "graph" },
      });
  }
  return {
    context,
    composition: composition!,
    graph: deepFreeze(graph!),
    compositionIdentity: compositionIdentity!,
    graphIdentity,
    bounds,
    rooms,
    byRoom: new Map(rooms.map((r) => [r.vertex.roomKey, r])),
    variants,
  };
}
