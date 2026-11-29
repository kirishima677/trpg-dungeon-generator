import { compareIds } from "../canonical";
import type { GraphTick, GraphStatistics } from "./types";
import { GRAPH_LIMITS } from "./types";
export interface LogicalEdge {
  sourceRoomKey: string;
  targetRoomKey: string;
  type?: string;
}
const noop: GraphTick = () => {};
export function normalizeEdgeEndpoints(a: string, b: string): [string, string] {
  if (typeof a !== "string" || typeof b !== "string" || !a || !b || a === b)
    throw new Error("辺には異なる2つのRoom Keyが必要です。");
  return compareIds(a, b) < 0 ? [a, b] : [b, a];
}
export const graphEdgeKey = (a: string, b: string) =>
  `edge:${JSON.stringify(normalizeEdgeEndpoints(a, b))}`;
export function buildAdjacency(
  keys: readonly string[],
  edges: readonly LogicalEdge[],
  normalOnly = false,
  tick: GraphTick = noop,
): Map<string, Set<string>> {
  const adj = new Map(keys.map((k) => [k, new Set<string>()]));
  if (adj.size !== keys.length) throw new Error("Room Keyが重複しています。");
  const seen = new Set<string>();
  for (const e of edges) {
    tick();
    const key = graphEdgeKey(e.sourceRoomKey, e.targetRoomKey);
    if (seen.has(key)) throw new Error("辺が重複しています。");
    seen.add(key);
    if (!adj.has(e.sourceRoomKey) || !adj.has(e.targetRoomKey))
      throw new Error("辺の端点が存在しません。");
    if (normalOnly && e.type === "secret") continue;
    adj.get(e.sourceRoomKey)!.add(e.targetRoomKey);
    adj.get(e.targetRoomKey)!.add(e.sourceRoomKey);
  }
  return adj;
}
export function connectedComponents(
  adj: ReadonlyMap<string, ReadonlySet<string>>,
  tick: GraphTick = noop,
): string[][] {
  const seen = new Set<string>(),
    result: string[][] = [];
  for (const start of [...adj.keys()].sort(compareIds)) {
    tick();
    if (seen.has(start)) continue;
    const queue = [start];
    seen.add(start);
    for (let i = 0; i < queue.length; i++)
      for (const next of adj.get(queue[i])!) {
        tick();
        if (!seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    result.push(queue.sort(compareIds));
  }
  return result;
}
export function shortestLogicalDistances(
  adj: ReadonlyMap<string, ReadonlySet<string>>,
  start: string,
  tick: GraphTick = noop,
): Map<string, number> {
  if (!adj.has(start)) throw new Error("始点がありません。");
  const distances = new Map([[start, 0]]),
    queue = [start];
  for (let i = 0; i < queue.length; i++)
    for (const next of adj.get(queue[i])!) {
      tick();
      if (!distances.has(next)) {
        distances.set(next, distances.get(queue[i])! + 1);
        queue.push(next);
      }
    }
  return distances;
}
export function graphCuts(
  adj: ReadonlyMap<string, ReadonlySet<string>>,
  tick: GraphTick = noop,
) {
  const visited = new Map<string, number>(),
    low = new Map<string, number>(),
    bridges: string[] = [],
    articulation = new Set<string>();
  let time = 0;
  const visit = (v: string, parent?: string) => {
    tick();
    visited.set(v, ++time);
    low.set(v, time);
    let children = 0;
    for (const w of [...adj.get(v)!].sort(compareIds)) {
      tick();
      if (w === parent) continue;
      if (!visited.has(w)) {
        children++;
        visit(w, v);
        low.set(v, Math.min(low.get(v)!, low.get(w)!));
        if (low.get(w)! > visited.get(v)!) bridges.push(graphEdgeKey(v, w));
        if (parent !== undefined && low.get(w)! >= visited.get(v)!)
          articulation.add(v);
      } else low.set(v, Math.min(low.get(v)!, visited.get(w)!));
    }
    if (parent === undefined && children > 1) articulation.add(v);
  };
  for (const v of [...adj.keys()].sort(compareIds))
    if (!visited.has(v)) visit(v);
  return {
    bridges: bridges.sort(compareIds),
    articulationPoints: [...articulation].sort(compareIds),
  };
}
function distribution(values: number[]) {
  const counts = new Map<number, number>();
  for (const n of values) counts.set(n, (counts.get(n) ?? 0) + 1);
  return [...counts]
    .sort(([a], [b]) => a - b)
    .map(([degree, count]) => ({ degree, count }));
}
export function analyzeGraph(
  keys: readonly string[],
  edges: readonly LogicalEdge[],
  tick: GraphTick = noop,
): GraphStatistics {
  const all = buildAdjacency(keys, edges, false, tick),
    normal = buildAdjacency(keys, edges, true, tick),
    components = connectedComponents(all, tick),
    normalComponents = connectedComponents(normal, tick),
    degrees = keys.map((k) => all.get(k)!.size),
    normalDegrees = keys.map((k) => normal.get(k)!.size),
    cuts = graphCuts(all, tick),
    normalCuts = graphCuts(normal, tick),
    normalEdges = edges.filter((e) => e.type !== "secret").length;
  const result: GraphStatistics = {
    vertexCount: keys.length,
    edgeCount: edges.length,
    normalEdgeCount: normalEdges,
    secretEdgeCount: edges.length - normalEdges,
    connectedComponentCount: components.length,
    normalConnectedComponentCount: normalComponents.length,
    independentCycleCount: edges.length - keys.length + components.length,
    normalIndependentCycleCount:
      normalEdges - keys.length + normalComponents.length,
    minDegree: degrees.length ? Math.min(...degrees) : 0,
    maxDegree: degrees.length ? Math.max(...degrees) : 0,
    averageDegree: keys.length ? (2 * edges.length) / keys.length : 0,
    leafCount: degrees.filter((d) => d === 1).length,
    normalLeafCount: normalDegrees.filter((d) => d === 1).length,
    branchingVertexCount: degrees.filter((d) => d >= 3).length,
    normalBranchingVertexCount: normalDegrees.filter((d) => d >= 3).length,
    degreeDistribution: distribution(degrees),
    normalDegreeDistribution: distribution(normalDegrees),
    bridgeCount: cuts.bridges.length,
    articulationPointCount: cuts.articulationPoints.length,
    normalBridgeCount: normalCuts.bridges.length,
    normalArticulationPointCount: normalCuts.articulationPoints.length,
    distanceStatus:
      keys.length > GRAPH_LIMITS.distanceVertices
        ? "omitted-for-size"
        : components.length !== 1 || normalComponents.length !== 1
          ? "disconnected"
          : "computed",
  };
  if (result.distanceStatus === "computed") {
    const measure = (adj: Map<string, Set<string>>) => {
      let total = 0,
        diameter = 0;
      for (const key of keys)
        for (const [other, d] of shortestLogicalDistances(adj, key, tick)) {
          tick();
          if (compareIds(key, other) < 0) {
            total += d;
            diameter = Math.max(diameter, d);
          }
        }
      return {
        diameter,
        average:
          keys.length < 2 ? 0 : total / ((keys.length * (keys.length - 1)) / 2),
      };
    };
    const a = measure(all),
      b = measure(normal);
    Object.assign(result, {
      diameter: a.diameter,
      normalDiameter: b.diameter,
      averageShortestPathLength: a.average,
      normalAverageShortestPathLength: b.average,
    });
  }
  return result;
}
