import type { GraphState } from "./state";
import type { DungeonGraphPlan } from "./types";
import { DUNGEON_GRAPH_VERSION, GRAPH_SCHEMA_VERSION } from "./types";
import { analyzeGraph } from "./graphUtils";
import { topologyScore } from "./scoring";
import { deepFreeze, compareIds } from "../canonical";
export function finalizeGraph(
  state: GraphState,
  attemptIndex: number,
): DungeonGraphPlan {
  const { model, run } = state,
    composition = model.composition,
    keys = composition.rooms.map((r) => r.key);
  run.tick(state.edges.length + keys.length);
  const edges = state.edges
    .map((e, i) => ({
      key: e.edge.key,
      sourceRoomKey: keys[e.edge.a],
      targetRoomKey: keys[e.edge.b],
      type: e.type,
      reason: e.reason,
      generationIndex: i,
      satisfiedAdjacencyRuleIds: [...e.edge.requiredRuleIds],
    }))
    .sort((a, b) => compareIds(a.key, b.key));
  const statistics = analyzeGraph(keys, edges, run.tick);
  const vertices = composition.rooms.map((r, i) => ({
    roomKey: r.key,
    roomThemeId: r.roomThemeId,
    degree: state.adjacency[i].size,
    normalDegree: state.normalAdjacency[i].size,
    secretDegree: state.counts[i][2],
    neighborRoomKeys: [...state.adjacency[i]]
      .map((j) => keys[j])
      .sort(compareIds),
    normalNeighborRoomKeys: [...state.normalAdjacency[i]]
      .map((j) => keys[j])
      .sort(compareIds),
    eligiblePieceCandidates: state.pools[i],
  }));
  const requiredDemands = model.demands
    .map((d) => {
      const satisfiedByEdgeKeys: string[] = [];
      for (const edge of d.edges) {
        run.tick();
        if (state.used.has(edge))
          satisfiedByEdgeKeys.push(model.potentials[edge].key);
      }
      return {
        ruleId: d.ruleId,
        sourceRoomKey: keys[d.source],
        satisfiedByEdgeKeys: satisfiedByEdgeKeys.sort(compareIds),
      };
    })
    .sort((a, b) =>
      compareIds(
        JSON.stringify([a.ruleId, a.sourceRoomKey]),
        JSON.stringify([b.ruleId, b.sourceRoomKey]),
      ),
    );
  run.tick(state.pools.reduce((n, p) => n + p.length, 0));
  return deepFreeze({
    schemaVersion: GRAPH_SCHEMA_VERSION,
    graphVersion: DUNGEON_GRAPH_VERSION,
    inputFingerprint: { ...model.context.recipe.inputFingerprint },
    compositionIdentity: model.identity,
    execution: {
      seed: model.context.recipe.seed,
      randomVersion: { ...model.context.recipe.randomVersion },
      generatorVersion: model.context.recipe.generatorVersion,
      compositionVersion: composition.compositionVersion,
      compositionAttemptIndex: composition.execution.attemptIndex,
      graphAttemptIndex: attemptIndex,
    },
    vertices,
    edges,
    topology: {
      requestedStyle: model.context.settings.topology.style,
      score: topologyScore(state, statistics),
      preferredEdgeCount: state.edges.filter(
        (e) => e.edge.preferredRuleIds.length > 0,
      ).length,
      discouragedEdgeCount: state.edges.filter(
        (e) => e.edge.discouragedRuleIds.length > 0,
      ).length,
      additionalConnectionTarget: state.targetEdges - (keys.length - 1),
      optimization: "first-valid",
    },
    statistics,
    constraintEvaluation: {
      normalConnected: true,
      requiredDemands,
      forbiddenViolationCount: 0,
      connectorAssignmentsFeasible: true,
      minimumOccupiedCells: state.minimumArea,
      maximumOccupiedCells: state.pools.reduce(
        (n, p) => n + Math.max(...p.map((p) => p.occupiedCellCount)),
        0,
      ),
      additionalConnectionCount: edges.length - keys.length + 1,
      physicalPlacement: "not-evaluated",
      routing: "not-evaluated",
    },
  });
}
