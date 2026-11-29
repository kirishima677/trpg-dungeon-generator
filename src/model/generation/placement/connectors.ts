import type { GraphEdge } from "../graph/types";
import { canMatchDistinctRequirements } from "../graph/connectorMatching";
import { isDirectConnection } from "../../../editor/connectors/routing/routeUtils";
import type {
  GeneratedRoomPlacement,
  PlacementWorldConnector,
  PlannedConnectionCandidates,
  PlacementIssue,
  GridPoint,
} from "./types";
import { PLACEMENT_LIMITS } from "./types";
import { PlacementRun, PlacementStop, placementIssue } from "./runtime";
import { PlacementOccupancyGrid } from "./occupancy";
import type { PlacementModel } from "./model";

export function classifyConnector(
  c: PlacementWorldConnector,
  grid: PlacementOccupancyGrid,
): PlacementWorldConnector {
  if (!grid.inBounds(c.outside)) return { ...c, availability: "out-of-bounds" };
  const owner = grid.getOwner(c.outside);
  return owner
    ? {
        ...c,
        availability: owner === c.roomKey ? "self-blocked" : "blocked-by-room",
        blockedByRoomKey: owner,
      }
    : { ...c, availability: "free" };
}
/** Existing corridor cells count both exterior endpoints; direct joins use zero. */
export function connectorDistanceLowerBound(
  a: PlacementWorldConnector,
  b: PlacementWorldConnector,
) {
  const direct = isDirectConnection({
    from: { position: a.boundary, direction: a.direction },
    to: { position: b.boundary, direction: b.direction },
  });
  return {
    direct,
    distanceLowerBound: direct
      ? 0
      : Math.abs(a.outside.x - b.outside.x) +
        Math.abs(a.outside.y - b.outside.y) +
        1,
  };
}
export class FreeSpaceConnectivity {
  private revision = -1;
  private labels: Int32Array;
  private readonly queue: Int32Array;
  private nextLabel = 1;
  readonly grid: PlacementOccupancyGrid;
  constructor(grid: PlacementOccupancyGrid) {
    this.grid = grid;
    this.labels = new Int32Array(grid.width * grid.height);
    this.queue = new Int32Array(grid.width * grid.height);
  }
  label(p: GridPoint, run: PlacementRun): number {
    if (this.revision !== this.grid.revision) {
      run.tick(1 + Math.ceil(this.labels.length / 1024));
      this.labels.fill(0);
      this.nextLabel = 1;
      this.revision = this.grid.revision;
    }
    if (this.grid.isOccupied(p)) return 0;
    const start = p.y * this.grid.width + p.x;
    if (this.labels[start]) return this.labels[start];
    run.metrics.floodFillEvaluations++;
    const label = this.nextLabel++;
    let head = 0,
      tail = 1;
    this.queue[0] = start;
    this.labels[start] = label;
    while (head < tail) {
      run.tick();
      run.metrics.floodFillVisitedCells++;
      const i = this.queue[head++],
        x = i % this.grid.width,
        y = Math.floor(i / this.grid.width);
      for (const [nx, ny] of [
        [x, y - 1],
        [x + 1, y],
        [x, y + 1],
        [x - 1, y],
      ]) {
        if (nx < 0 || ny < 0 || nx >= this.grid.width || ny >= this.grid.height)
          continue;
        const ni = ny * this.grid.width + nx;
        if (this.labels[ni] || this.grid.isOccupied({ x: nx, y: ny })) continue;
        this.labels[ni] = label;
        this.queue[tail++] = ni;
      }
    }
    return label;
  }
  same(a: GridPoint, b: GridPoint, run: PlacementRun) {
    const label = this.label(a, run);
    return label !== 0 && label === this.label(b, run);
  }
}
export interface PhysicalEvaluation {
  rooms: GeneratedRoomPlacement[];
  connections: PlannedConnectionCandidates[];
}
export const isPhysicalEvaluation = (
  value: PhysicalEvaluation | PlacementIssue,
): value is PhysicalEvaluation => "connections" in value;
export function evaluatePhysicalConnectors(
  model: PlacementModel,
  placements: ReadonlyMap<string, GeneratedRoomPlacement>,
  grid: PlacementOccupancyGrid,
  run: PlacementRun,
  freeSpace?: FreeSpaceConnectivity,
): PhysicalEvaluation | PlacementIssue {
  const rooms = [...placements.values()]
      .sort((a, b) =>
        a.roomKey < b.roomKey ? -1 : a.roomKey > b.roomKey ? 1 : 0,
      )
      .map((r) => ({
        ...r,
        connectors: r.connectors.map((c) => {
          run.tick();
          run.metrics.connectorChecks++;
          return classifyConnector(c, grid);
        }),
      })),
    byRoom = new Map(rooms.map((r) => [r.roomKey, r])),
    connections: PlannedConnectionCandidates[] = [];
  let totalPairs = 0;
  for (const e of model.graph.edges) {
    run.tick();
    const a = byRoom.get(e.sourceRoomKey),
      b = byRoom.get(e.targetRoomKey);
    if (!a || !b) continue;
    const candidates: PlannedConnectionCandidates["candidates"] = [];
    for (const ca of a.connectors)
      for (const cb of b.connectors) {
        run.tick();
        run.metrics.connectorPairEvaluations++;
        if (
          !ca.connectionTypes.includes(e.type) ||
          !cb.connectionTypes.includes(e.type) ||
          ca.width !== 1 ||
          cb.width !== 1
        )
          continue;
        const distance = connectorDistanceLowerBound(ca, cb);
        if (distance.direct) {
          if (
            grid.getOwner(ca.outside) !== b.roomKey ||
            grid.getOwner(cb.outside) !== a.roomKey
          )
            continue;
        } else if (ca.availability !== "free" || cb.availability !== "free")
          continue;
        if (
          distance.distanceLowerBound >
          (model.context.settings.routing.maxCorridorLengthCells ?? 4096)
        )
          continue;
        candidates.push({
          sourceConnectorId: ca.id,
          targetConnectorId: cb.id,
          ...distance,
          routingFeasibility: "not-evaluated",
        });
        if (++totalPairs > PLACEMENT_LIMITS.pairCandidates)
          throw new PlacementStop(
            "budget-exceeded",
            placementIssue(
              "PLACEMENT_PAIR_CANDIDATE_LIMIT",
              "Connectorペア候補の上限に達しました。",
            ),
          );
      }
    if (!candidates.length)
      return placementIssue(
        "PLACEMENT_NO_CONNECTOR_PAIR",
        "境界・閉塞・距離条件を満たすConnectorペアがありません。",
        { edgeKey: e.key },
      );
    connections.push({
      edgeKey: e.key,
      sourceRoomKey: e.sourceRoomKey,
      targetRoomKey: e.targetRoomKey,
      type: e.type,
      candidates,
    });
  }
  const checkRooms = (): PlacementIssue | undefined => {
    const byEdge = new Map(connections.map((e) => [e.edgeKey, e]));
    for (const room of rooms) {
      run.tick();
      run.metrics.connectorMatchingEvaluations++;
      const incident = model.byRoom.get(room.roomKey)!.incident;
      if (
        !canMatchDistinctRequirements(
          incident,
          room.connectors,
          (e: GraphEdge, c: PlacementWorldConnector) => {
            const closed = byEdge.get(e.key);
            return closed
              ? closed.candidates.some((p) => {
                  run.tick();
                  return (
                    (room.roomKey === closed.sourceRoomKey
                      ? p.sourceConnectorId
                      : p.targetConnectorId) === c.id
                  );
                })
              : c.availability === "free" && c.connectionTypes.includes(e.type);
          },
          run.tick,
        )
      )
        return placementIssue(
          "PLACEMENT_CONNECTOR_ASSIGNMENT_INFEASIBLE",
          "将来の接続を含む全要求を異なるConnectorへ割り当てられません。",
          { roomKey: room.roomKey },
        );
    }
  };
  const issue = checkRooms();
  if (issue) return issue;
  if (freeSpace) {
    for (const edge of connections) {
      run.tick();
      const a = byRoom.get(edge.sourceRoomKey)!,
        b = byRoom.get(edge.targetRoomKey)!,
        ac = new Map(a.connectors.map((c) => [c.id, c])),
        bc = new Map(b.connectors.map((c) => [c.id, c]));
      edge.candidates = edge.candidates
        .filter((p) => {
          run.tick();
          return (
            p.direct ||
            freeSpace.same(
              ac.get(p.sourceConnectorId)!.outside,
              bc.get(p.targetConnectorId)!.outside,
              run,
            )
          );
        })
        .map((p) => ({ ...p, routingFeasibility: "potentially-reachable" }));
      if (!edge.candidates.length)
        return placementIssue(
          "PLACEMENT_FREE_SPACE_DISCONNECTED",
          "全Connectorペアの外側セルが異なる空き領域にあります。",
          { edgeKey: edge.edgeKey },
        );
    }
    const issue = checkRooms();
    if (issue) return issue;
  }
  return { rooms, connections };
}
