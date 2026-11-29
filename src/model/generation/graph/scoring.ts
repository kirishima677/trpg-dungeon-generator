import type { GraphState } from "./state";
import type { PotentialEdge } from "./model";
import type { GraphStatistics } from "./types";
export function edgePreference(state: GraphState, e: PotentialEdge): number {
  const t = state.model.context.settings.topology,
    a = state.adjacency[e.a].size,
    b = state.adjacency[e.b].size;
  let score = 64 + e.softScore;
  const leafDelta =
      Number(a === 0) + Number(b === 0) - Number(a === 1) - Number(b === 1),
    branchDelta = Number(a === 2) + Number(b === 2);
  score +=
    Math.round(32 * (2 * t.deadEndPreference - 1)) * leafDelta +
    Math.round(32 * (2 * t.branchingPreference - 1)) * branchDelta;
  if (t.style === "linear")
    score +=
      48 * (Number(a === 1) + Number(b === 1)) -
      56 * (Number(a >= 2) + Number(b >= 2));
  else if (t.style === "branching")
    score +=
      Math.round(96 * t.branchingPreference) * branchDelta -
      12 * (Number(a >= 3) + Number(b >= 3));
  else if (t.style === "hub-and-spoke")
    score +=
      32 * (a + b) +
      8 * (state.model.maxDegrees[e.a] + state.model.maxDegrees[e.b]);
  else if (t.style === "loop-rich")
    score += 16 * (Number(a === 1) + Number(b === 1));
  return Math.max(1, Math.min(1024, score));
}
export function topologyScore(
  state: GraphState,
  statistics: GraphStatistics,
): number {
  const t = state.model.context.settings.topology;
  let score = state.edges.reduce((n, e) => n + e.edge.softScore, 0);
  score +=
    Math.round(32 * t.branchingPreference) * statistics.branchingVertexCount +
    Math.round(32 * t.deadEndPreference) * statistics.leafCount;
  if (t.style === "linear")
    score +=
      16 * (statistics.diameter ?? 0) - 64 * statistics.branchingVertexCount;
  else if (t.style === "branching")
    score += 48 * statistics.branchingVertexCount;
  else if (t.style === "hub-and-spoke")
    score += 32 * statistics.maxDegree * statistics.maxDegree;
  else if (t.style === "loop-rich")
    score +=
      64 * statistics.independentCycleCount +
      32 * statistics.normalIndependentCycleCount -
      8 * statistics.bridgeCount;
  return score;
}
