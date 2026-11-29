import type { CorridorSearchState } from "./state";
import { canonicalSerialize, compareIds, deepFreeze } from "../canonical";
import { CORRIDOR_GENERATION_VERSION, CORRIDOR_SCHEMA_VERSION } from "./types";
import type { CorridorPlan, RoutingIssue } from "./types";
import { deriveCorridorNetwork, analyzePhysicalNetwork } from "./network";
import { routingIssue } from "./runtime";
export function finalizeCorridors(
  state: CorridorSearchState,
  attemptIndex: number,
): CorridorPlan | RoutingIssue {
  const { model, run } = state;
  const connections = [...state.routes.values()].sort((a, b) =>
    compareIds(a.edgeKey, b.edgeKey),
  );
  if (connections.length !== model.edges.length)
    return routingIssue(
      "ROUTING_PLAN_INVALID",
      "全論理辺が生成されていません。",
    );
  const { network, contributions } = deriveCorridorNetwork(
    model,
    connections,
    run,
  );
  const snapshot = state.occupancy.snapshot(run.tick).map((c) => ({
    x: c.x,
    y: c.y,
    type: c.type,
    layer: c.layer,
    connections: c.connectionMask,
    sourceConnectionIds: c.ownerEdgeKeys,
  }));
  if (canonicalSerialize(snapshot) !== canonicalSerialize(network.cells))
    return routingIssue(
      "ROUTING_DIRECTION_MASK_INVALID",
      "探索中の占有・マスクが経路からの独立再構築と一致しません。",
    );
  const physical = analyzePhysicalNetwork(model, connections, network, run);
  if ("code" in physical) return physical;
  if (!physical.normalPhysicallyConnected)
    return routingIssue(
      "ROUTING_NORMAL_NETWORK_DISCONNECTED",
      "通常接続だけでは物理的に全室へ到達できません。",
    );
  const lengths = connections.map((r) =>
      r.geometry.kind === "direct" ? 0 : r.geometry.cells.length,
    ),
    totalPathCellCount = lengths.reduce((a, b) => a + b, 0);
  let totalTurns = 0;
  for (const cells of contributions.values())
    for (const c of cells) {
      run.tick();
      if (
        c.connections !== 5 &&
        c.connections !== 10 &&
        popcount(c.connections) === 2
      )
        totalTurns++;
    }
  const shared = network.cells.filter(
      (c) => c.sourceConnectionIds.length > 1,
    ).length,
    normalCells = network.cells.filter((c) => c.layer === "normal").length;
  return deepFreeze({
    schemaVersion: CORRIDOR_SCHEMA_VERSION,
    routingVersion: CORRIDOR_GENERATION_VERSION,
    inputFingerprint: { ...model.context.recipe.inputFingerprint },
    compositionIdentity: model.upstream.compositionIdentity,
    graphIdentity: model.upstream.graphIdentity,
    placementIdentity: model.placementIdentity,
    execution: {
      seed: model.context.recipe.seed,
      randomVersion: { ...model.context.recipe.randomVersion },
      generatorVersion: model.context.recipe.generatorVersion,
      compositionVersion: model.upstream.composition.compositionVersion,
      graphVersion: model.upstream.graph.graphVersion,
      placementVersion: model.placement.placementVersion,
      compositionAttemptIndex:
        model.upstream.composition.execution.attemptIndex,
      graphAttemptIndex: model.upstream.graph.execution.graphAttemptIndex,
      placementAttemptIndex: model.placement.execution.placementAttemptIndex,
      routingAttemptIndex: attemptIndex,
    },
    mapBounds: { ...model.placement.mapBounds },
    connections,
    network,
    physicalAdjacency: physical.adjacency,
    statistics: {
      roomCount: model.rooms.length,
      logicalEdgeCount: model.edges.length,
      routedEdgeCount: connections.length,
      directConnectionCount: lengths.filter((n) => n === 0).length,
      normalConnectionCount: connections.filter((r) => r.type !== "secret")
        .length,
      secretConnectionCount: connections.filter((r) => r.type === "secret")
        .length,
      totalPathCellCount,
      uniqueCorridorCellCount: network.cells.length,
      normalCorridorCellCount: normalCells,
      secretCorridorCellCount: network.cells.length - normalCells,
      sharedCorridorCellCount: shared,
      maxPathLength: lengths.length ? Math.max(...lengths) : 0,
      averagePathLength: lengths.length
        ? totalPathCellCount / lengths.length
        : 0,
      totalTurns,
      junctionCount: network.cells.filter((c) => popcount(c.connections) >= 3)
        .length,
      normalPhysicallyConnected: true,
      additionalPhysicalAdjacencyCount: physical.adjacency.filter(
        (a) => a.visibility === "normal" && !a.logical,
      ).length,
      forbiddenThemePhysicalAdjacencyCount: physical.adjacency.filter(
        (a) => a.forbiddenRuleIds.length > 0,
      ).length,
      reuseRatio: totalPathCellCount
        ? 1 - network.cells.length / totalPathCellCount
        : 0,
    },
    constraintEvaluation: {
      allLogicalEdgesRouted: true,
      connectorAssignments: "verified",
      roomCollisionFree: true,
      pathLengths: "verified",
      totalCorridorCells: "verified",
      allowCorridorMerging: model.context.settings.routing.allowCorridorMerging,
      secretSeparation: "verified",
      directionMasks: "verified",
      normalPhysicalConnectivity: "verified",
      network: "rebuilt-from-paths",
      documentApplication: "not-evaluated",
    },
  });
}
export const popcount = (mask: number) =>
  (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1) + ((mask >> 3) & 1);
