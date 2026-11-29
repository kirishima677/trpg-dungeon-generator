import type { GenerationContext } from "../context";
import { canonicalSerialize, deepFreeze } from "../canonical";
import { sha256 } from "../../random";
import { PlacementRun, PlacementStop } from "../placement/runtime";
import {
  preparePlacementModel,
  placePreparedVariant,
  variantKey,
} from "../placement/model";
import type { PlacementModel } from "../placement/model";
import {
  normalizePlacementOrder,
  validatePlacementUsingModel,
} from "../placement/validation";
import { PlacementOccupancyGrid } from "../placement/occupancy";
import type {
  RoomPlacementPlan,
  PlacementWorldConnector,
  PlannedConnectionCandidates,
  GeneratedRoomPlacement,
} from "../placement/types";
import { SparseOccupancyGrid } from "../../../editor/connectors/routing/occupancyGrid";
import type { ConnectorPairCandidate } from "../placement/types";
import { RoutingRun, RoutingStop, routingIssue } from "./runtime";
export interface RoutingPair extends ConnectorPairCandidate {
  source: PlacementWorldConnector;
  target: PlacementWorldConnector;
}
export interface RoutingEdge
  extends Omit<PlannedConnectionCandidates, "candidates"> {
  candidates: RoutingPair[];
  referencePair: string;
}
export interface CorridorModel {
  context: GenerationContext;
  upstream: PlacementModel;
  placement: RoomPlacementPlan;
  placementIdentity: string;
  rooms: GeneratedRoomPlacement[];
  roomGrid: PlacementOccupancyGrid;
  roomObstacles: SparseOccupancyGrid;
  edges: RoutingEdge[];
  byEdge: Map<string, RoutingEdge>;
}
export const pairKey = (pair: {
  sourceConnectorId: string;
  targetConnectorId: string;
}) => JSON.stringify([pair.sourceConnectorId, pair.targetConnectorId]);
export const portKey = (room: string, id: string) => JSON.stringify([room, id]);
export async function prepareCorridorModel(
  context: GenerationContext,
  composition: unknown,
  graph: unknown,
  placementValue: unknown,
  run: RoutingRun,
): Promise<CorridorModel> {
  const pr = new PlacementRun(context, {
    budget: run.upstreamBudget,
    signal: run.options.signal,
  });
  let upstream: PlacementModel, placement: RoomPlacementPlan;
  try {
    upstream = await preparePlacementModel(context, composition, graph, pr);
    placement = normalizePlacementOrder(placementValue);
    const issue = validatePlacementUsingModel(upstream, placement, pr);
    if (issue)
      throw new RoutingStop(
        "invalid-input",
        routingIssue("ROUTING_INVALID_PLACEMENT", issue.message, issue.context),
      );
  } catch (e) {
    if (e instanceof RoutingStop) throw e;
    if (e instanceof PlacementStop)
      throw new RoutingStop(
        e.status === "cancelled"
          ? "cancelled"
          : e.status === "budget-exceeded"
            ? "budget-exceeded"
            : "invalid-input",
        routingIssue(
          e.status === "cancelled"
            ? "ROUTING_CANCELLED"
            : e.status === "budget-exceeded"
              ? "ROUTING_WORK_BUDGET_EXCEEDED"
              : "ROUTING_INVALID_PLACEMENT",
          e.message,
        ),
      );
    throw new RoutingStop(
      "invalid-input",
      routingIssue(
        "ROUTING_INVALID_PLACEMENT",
        e instanceof Error ? e.message : "上流Planの形式が不正です。",
      ),
    );
  } finally {
    run.metrics.upstreamValidationUnits += pr.metrics.workUnits;
  }
  const text = canonicalSerialize(placement);
  run.tick(1 + Math.ceil(text.length / 1024));
  const hash = await sha256(new TextEncoder().encode(text));
  run.tick();
  const placementIdentity = Array.from(hash, (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
  const roomGrid = new PlacementOccupancyGrid(placement.mapBounds),
    rooms = placement.rooms.map((r) => {
      run.tick();
      const room = placePreparedVariant(
        upstream.variants.get(variantKey(r.pieceId, r.rotation))!,
        r.roomKey,
        r.roomThemeId,
        r.x,
        r.y,
      );
      roomGrid.occupy(r.roomKey, room.cells, run.tick);
      return room;
    });
  const allCells = rooms.flatMap((r) => r.cells);
  run.tick(allCells.length * 2);
  const roomObstacles = new SparseOccupancyGrid(allCells),
    byRoom = new Map(
      rooms.map((r) => [
        r.roomKey,
        new Map(r.connectors.map((c) => [c.id, c])),
      ]),
    ),
    reference = new Map(
      placement.referenceAssignment.map((p) => [p.edgeKey, pairKey(p)]),
    );
  const edges = placement.connections.map((e) => {
    run.tick(e.candidates.length + 1);
    return {
      ...e,
      candidates: e.candidates.map((p) => ({
        ...p,
        source: byRoom.get(e.sourceRoomKey)!.get(p.sourceConnectorId)!,
        target: byRoom.get(e.targetRoomKey)!.get(p.targetConnectorId)!,
      })),
      referencePair: reference.get(e.edgeKey)!,
    };
  });
  return {
    context,
    upstream,
    placement: deepFreeze(placement),
    placementIdentity,
    rooms: deepFreeze(rooms),
    roomGrid,
    roomObstacles,
    edges,
    byEdge: new Map(edges.map((e) => [e.edgeKey, e])),
  };
}
