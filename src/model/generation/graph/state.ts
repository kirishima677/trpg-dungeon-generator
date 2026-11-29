import type { PlannedPieceCandidate } from "../composition/types";
import type {
  GeneratedConnectionType,
  GraphEdgeReason,
  GraphIssue,
} from "./types";
import { GRAPH_CONNECTION_TYPES } from "./types";
import type { GraphModel, PotentialEdge } from "./model";
import { graphIssue } from "./model";
import { GraphRun } from "./runtime";
export interface SearchEdge {
  edge: PotentialEdge;
  type: GeneratedConnectionType;
  reason: GraphEdgeReason;
}
export interface GraphChange {
  aPool: PlannedPieceCandidate[];
  bPool: PlannedPieceCandidate[];
  area: number;
  searchEdge: SearchEdge;
}
export class GraphState {
  readonly model: GraphModel;
  readonly run: GraphRun;
  readonly targetEdges: number;
  readonly edges: SearchEdge[] = [];
  readonly used = new Set<number>();
  readonly adjacency: Set<number>[];
  readonly normalAdjacency: Set<number>[];
  readonly counts: number[][];
  readonly pools: PlannedPieceCandidate[][];
  readonly demandCounts: number[];
  minimumArea: number;
  constructor(model: GraphModel, targetEdges: number, run: GraphRun) {
    this.model = model;
    this.run = run;
    this.targetEdges = targetEdges;
    this.adjacency = model.composition.rooms.map(() => new Set());
    this.normalAdjacency = model.composition.rooms.map(() => new Set());
    this.counts = model.composition.rooms.map(() => [0, 0, 0]);
    this.pools = model.composition.rooms.map((r) => r.pieceCandidates);
    this.demandCounts = model.demands.map(() => 0);
    this.minimumArea = this.pools.reduce(
      (n, p) => n + Math.min(...p.map((p) => p.occupiedCellCount)),
      0,
    );
  }
  canTry(e: PotentialEdge, type: GeneratedConnectionType) {
    return (
      !this.used.has(e.index) &&
      this.edges.length < this.targetEdges &&
      e.types.includes(type) &&
      this.adjacency[e.a].size < this.model.maxDegrees[e.a] &&
      this.adjacency[e.b].size < this.model.maxDegrees[e.b]
    );
  }
  add(
    e: PotentialEdge,
    type: GeneratedConnectionType,
    reason: GraphEdgeReason,
  ): GraphChange | GraphIssue {
    this.run.tick();
    this.run.metrics.edgeEvaluations++;
    if (!this.canTry(e, type))
      return graphIssue(
        "GRAPH_DEGREE_LIMIT_EXCEEDED",
        "辺の重複・接続種別・次数・辺数の条件に違反します。",
        { edgeKey: e.key },
      );
    const t = GRAPH_CONNECTION_TYPES.indexOf(type),
      aCounts = [...this.counts[e.a]],
      bCounts = [...this.counts[e.b]];
    aCounts[t]++;
    bCounts[t]++;
    const aPool = this.model.matching(e.a, aCounts),
      bPool = this.model.matching(e.b, bCounts);
    if (!aPool.length || !bPool.length)
      return graphIssue(
        "GRAPH_CONNECTOR_ASSIGNMENT_INFEASIBLE",
        "全接続を同じPiece・回転の異なるConnectorへ割り当てられません。",
        { edgeKey: e.key },
      );
    const area =
      this.minimumArea -
      Math.min(...this.pools[e.a].map((p) => p.occupiedCellCount)) -
      Math.min(...this.pools[e.b].map((p) => p.occupiedCellCount)) +
      Math.min(...aPool.map((p) => p.occupiedCellCount)) +
      Math.min(...bPool.map((p) => p.occupiedCellCount));
    this.run.tick(
      aPool.length +
        bPool.length +
        this.pools[e.a].length +
        this.pools[e.b].length,
    );
    if (
      area >
      Math.min(
        this.model.context.settings.scale.maxTotalOccupiedRoomCells ?? Infinity,
        this.model.context.settings.scale.maxMapWidthCells *
          this.model.context.settings.scale.maxMapHeightCells,
      )
    )
      return graphIssue(
        "GRAPH_OCCUPIED_CELL_LIMIT",
        "接続要求を満たすPieceの床セル数下限が上限を超えています。",
      );
    const searchEdge = { edge: e, type, reason },
      change = {
        aPool: this.pools[e.a],
        bPool: this.pools[e.b],
        area: this.minimumArea,
        searchEdge,
      };
    this.pools[e.a] = aPool;
    this.pools[e.b] = bPool;
    this.minimumArea = area;
    this.counts[e.a][t]++;
    this.counts[e.b][t]++;
    this.adjacency[e.a].add(e.b);
    this.adjacency[e.b].add(e.a);
    if (type !== "secret") {
      this.normalAdjacency[e.a].add(e.b);
      this.normalAdjacency[e.b].add(e.a);
    }
    for (const d of this.model.edgeDemands[e.index]) {
      this.run.tick();
      this.demandCounts[d]++;
    }
    this.used.add(e.index);
    this.edges.push(searchEdge);
    return change;
  }
  undo(change: GraphChange) {
    this.run.tick();
    const { edge: e, type } = change.searchEdge,
      t = GRAPH_CONNECTION_TYPES.indexOf(type);
    this.edges.pop();
    this.used.delete(e.index);
    this.adjacency[e.a].delete(e.b);
    this.adjacency[e.b].delete(e.a);
    if (type !== "secret") {
      this.normalAdjacency[e.a].delete(e.b);
      this.normalAdjacency[e.b].delete(e.a);
    }
    this.counts[e.a][t]--;
    this.counts[e.b][t]--;
    this.pools[e.a] = change.aPool;
    this.pools[e.b] = change.bPool;
    this.minimumArea = change.area;
    for (const d of this.model.edgeDemands[e.index]) {
      this.run.tick();
      this.demandCounts[d]--;
    }
  }
  components() {
    this.run.metrics.connectivityEvaluations++;
    const seen = new Set<number>(),
      result: number[][] = [];
    for (let i = 0; i < this.normalAdjacency.length; i++) {
      this.run.tick();
      if (seen.has(i)) continue;
      const queue = [i];
      seen.add(i);
      for (let j = 0; j < queue.length; j++)
        for (const next of this.normalAdjacency[queue[j]]) {
          this.run.tick();
          if (!seen.has(next)) {
            seen.add(next);
            queue.push(next);
          }
        }
      result.push(queue);
    }
    return result;
  }
}
export const isGraphChange = (
  value: GraphChange | GraphIssue,
): value is GraphChange => "searchEdge" in value;
