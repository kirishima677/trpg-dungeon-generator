import type { GenerationContext } from "../context";
import type {
  RoomCompositionPlan,
  PlannedPieceCandidate,
} from "../composition/types";
import type { GeneratedConnectionType, GraphIssue } from "./types";
import { GRAPH_CONNECTION_TYPES, GRAPH_LIMITS } from "./types";
import { GraphRun } from "./runtime";
import { graphEdgeKey } from "./graphUtils";
import { filterMatchingPieces } from "./connectorMatching";
export interface PotentialEdge {
  index: number;
  key: string;
  a: number;
  b: number;
  types: GeneratedConnectionType[];
  requiredRuleIds: string[];
  preferredRuleIds: string[];
  discouragedRuleIds: string[];
  softScore: number;
}
export interface RequiredDemand {
  ruleId: string;
  source: number;
  targets: Set<number>;
  edges: number[];
}
export interface GraphModel {
  context: GenerationContext;
  composition: RoomCompositionPlan;
  identity: string;
  potentials: PotentialEdge[];
  byKey: Map<string, PotentialEdge>;
  incident: number[][];
  demands: RequiredDemand[];
  edgeDemands: number[][];
  maxDegrees: number[];
  matching: (
    room: number,
    counts: readonly number[],
  ) => PlannedPieceCandidate[];
}
function strength(weight: number) {
  let steps = 0;
  for (let n = weight; n >= 1; n = Math.floor(n / 2)) steps++;
  return steps;
}
export function buildGraphModel(
  context: GenerationContext,
  composition: RoomCompositionPlan,
  identity: string,
  run: GraphRun,
): GraphModel {
  const n = composition.roomCount,
    index = new Map(composition.rooms.map((r, i) => [r.key, i])),
    pairRules = new Map<
      string,
      {
        forbidden: boolean;
        required: string[];
        preferred: string[];
        discouraged: string[];
        soft: number;
      }
    >();
  for (const r of composition.adjacencyRequirements)
    for (const a of r.sourceRoomKeys)
      for (const b of r.targetRoomKeys) {
        run.tick();
        if (a === b) continue;
        const key = graphEdgeKey(a, b);
        let p = pairRules.get(key);
        if (!p) {
          p = {
            forbidden: false,
            required: [],
            preferred: [],
            discouraged: [],
            soft: 0,
          };
          pairRules.set(key, p);
        }
        if (r.relation === "forbidden") p.forbidden = true;
        else if (r.relation === "required") {
          if (!p.required.includes(r.ruleId)) p.required.push(r.ruleId);
        } else {
          const list = r.relation === "preferred" ? p.preferred : p.discouraged;
          if (!list.includes(r.ruleId)) {
            list.push(r.ruleId);
            run.tick(33);
            p.soft +=
              (r.relation === "preferred" ? 1 : -1) *
              4 *
              strength(r.preferenceWeight ?? 1);
          }
        }
      }
  const cache = new Map<string, PlannedPieceCandidate[]>();
  const matching = (room: number, counts: readonly number[]) => {
    run.tick();
    const key = JSON.stringify([room, ...counts]),
      cached = cache.get(key);
    if (cached) {
      run.metrics.matchingCacheHits++;
      return cached;
    }
    const reqs: GeneratedConnectionType[] = [];
    for (let t = 0; t < 3; t++)
      for (let k = 0; k < counts[t]; k++) {
        run.tick();
        reqs.push(GRAPH_CONNECTION_TYPES[t]);
      }
    const result = filterMatchingPieces(
      composition.rooms[room].pieceCandidates,
      reqs,
      run.tick,
      () => {
        run.metrics.connectorMatchingEvaluations++;
      },
    );
    if (cache.size < GRAPH_LIMITS.matchingCache) cache.set(key, result);
    return result;
  };
  const available = composition.rooms.map((_, i) =>
    GRAPH_CONNECTION_TYPES.filter((t, j) => {
      run.tick();
      if (context.settings.topology.connectionTypeWeights[t] === 0)
        return false;
      const counts = [0, 0, 0];
      counts[j] = 1;
      return matching(i, counts).length > 0;
    }),
  );
  const potentials: PotentialEdge[] = [],
    byKey = new Map<string, PotentialEdge>(),
    incident: number[][] = Array.from({ length: n }, () => []);
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++) {
      run.tick();
      run.metrics.edgeEvaluations++;
      const key = graphEdgeKey(
          composition.rooms[a].key,
          composition.rooms[b].key,
        ),
        rules = pairRules.get(key);
      if (rules?.forbidden) continue;
      run.tick(3);
      const types = GRAPH_CONNECTION_TYPES.filter(
        (t) => available[a].includes(t) && available[b].includes(t),
      );
      if (!types.length) continue;
      const edge: PotentialEdge = {
        index: potentials.length,
        key,
        a,
        b,
        types,
        requiredRuleIds: (rules?.required ?? []).sort(),
        preferredRuleIds: (rules?.preferred ?? []).sort(),
        discouragedRuleIds: (rules?.discouraged ?? []).sort(),
        softScore: Math.max(-512, Math.min(512, rules?.soft ?? 0)),
      };
      potentials.push(edge);
      byKey.set(key, edge);
      incident[a].push(edge.index);
      incident[b].push(edge.index);
    }
  const demands: RequiredDemand[] = [],
    edgeDemands: number[][] = potentials.map(() => []);
  for (const r of composition.adjacencyRequirements)
    if (r.relation === "required")
      for (const sourceKey of r.sourceRoomKeys) {
        run.tick();
        const source = index.get(sourceKey)!,
          targets = new Set(
            r.targetRoomKeys
              .filter((k) => k !== sourceKey)
              .map((k) => index.get(k)!),
          );
        const edges: number[] = [];
        for (const target of targets) {
          run.tick();
          const edge = byKey.get(
            graphEdgeKey(sourceKey, composition.rooms[target].key),
          );
          if (edge) edges.push(edge.index);
        }
        const d = { ruleId: r.ruleId, source, targets, edges };
        for (const e of edges) edgeDemands[e].push(demands.length);
        demands.push(d);
      }
  const maxDegrees = composition.rooms.map((r, i) =>
    Math.min(
      context.settings.topology.maxRoomDegree,
      r.capabilities.maxDegree,
      n - 1,
      incident[i].length,
    ),
  );
  run.metrics.potentialEdgeCount = potentials.length;
  return {
    context,
    composition,
    identity,
    potentials,
    byKey,
    incident,
    demands,
    edgeDemands,
    maxDegrees,
    matching,
  };
}
export const graphIssue = (
  code: string,
  message: string,
  context?: Record<string, string | number>,
): GraphIssue => ({ code, message, ...(context ? { context } : {}) });
