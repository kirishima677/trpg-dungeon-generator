import { deepFreeze } from "../canonical";
import type { PlacementModel } from "./model";
import type { PhysicalEvaluation } from "./connectors";
import { occupiedPlacementBounds } from "./state";
import type { RoomPlacementPlan, ReferenceConnectorAssignment } from "./types";
import { ROOM_PLACEMENT_VERSION, PLACEMENT_SCHEMA_VERSION } from "./types";
import type { PlacementRun } from "./runtime";
export function finalizePlacement(
  model: PlacementModel,
  physical: PhysicalEvaluation,
  witness: ReferenceConnectorAssignment[],
  attemptIndex: number,
  run: PlacementRun,
): RoomPlacementPlan {
  const { rooms, connections } = physical;
  run.tick(rooms.length + connections.length);
  const occupiedBounds = occupiedPlacementBounds(rooms),
    area = occupiedBounds.w * occupiedBounds.h,
    occupied = rooms.reduce((n, r) => n + r.cells.length, 0),
    lengths = connections.map((e) =>
      e.candidates.reduce(
        (n, p) => Math.min(n, p.distanceLowerBound),
        Infinity,
      ),
    );
  run.tick(connections.reduce((n, e) => n + e.candidates.length, 0));
  const usable = new Set<string>();
  for (const e of connections)
    for (const p of e.candidates) {
      usable.add(JSON.stringify([e.sourceRoomKey, p.sourceConnectorId]));
      usable.add(JSON.stringify([e.targetRoomKey, p.targetConnectorId]));
    }
  let available = 0,
    total = 0;
  for (const r of rooms)
    for (const c of r.connectors) {
      run.tick();
      total++;
      if (
        c.availability === "free" ||
        usable.has(JSON.stringify([r.roomKey, c.id]))
      )
        available++;
    }
  return deepFreeze({
    schemaVersion: PLACEMENT_SCHEMA_VERSION,
    placementVersion: ROOM_PLACEMENT_VERSION,
    inputFingerprint: { ...model.context.recipe.inputFingerprint },
    compositionIdentity: model.compositionIdentity,
    graphIdentity: model.graphIdentity,
    execution: {
      seed: model.context.recipe.seed,
      randomVersion: { ...model.context.recipe.randomVersion },
      generatorVersion: model.context.recipe.generatorVersion,
      compositionVersion: model.composition.compositionVersion,
      graphVersion: model.graph.graphVersion,
      compositionAttemptIndex: model.composition.execution.attemptIndex,
      graphAttemptIndex: model.graph.execution.graphAttemptIndex,
      placementAttemptIndex: attemptIndex,
    },
    mapBounds: { ...model.bounds },
    rooms,
    connections,
    referenceAssignment: witness.map(
      ({ edgeKey, sourceConnectorId, targetConnectorId }) => ({
        edgeKey,
        sourceConnectorId,
        targetConnectorId,
      }),
    ),
    occupiedBounds,
    statistics: {
      roomCount: rooms.length,
      occupiedRoomCells: occupied,
      occupiedBoundingWidth: occupiedBounds.w,
      occupiedBoundingHeight: occupiedBounds.h,
      occupiedBoundingArea: area,
      roomOccupancyRatio: area ? occupied / area : 0,
      mapOccupancyRatio: occupied / (model.bounds.width * model.bounds.height),
      averageConnectionLowerBound: lengths.length
        ? lengths.reduce((a, b) => a + b, 0) / lengths.length
        : 0,
      maximumConnectionLowerBound: lengths.length ? Math.max(...lengths) : 0,
      availableConnectorCount: available,
      blockedConnectorCount: total - available,
      connectorPairCandidateCount: connections.reduce(
        (n, e) => n + e.candidates.length,
        0,
      ),
    },
    constraintEvaluation: {
      allRoomsPlaced: true,
      collisionFree: true,
      roomClearanceCells: model.context.settings.placement.roomClearanceCells,
      occupiedCellLimitSatisfied: true,
      individualEdgeCandidates: "verified",
      roomConnectorMatching: "feasible",
      globalConnectorPairAssignment: "feasible",
      referenceAssignment: "non-binding",
      freeSpaceConnectivity: "checked",
      corridorLength: "lower-bounds-only",
      routing: "not-evaluated",
      simultaneousRoutes: "not-evaluated",
      maxTotalCorridorCells: "not-evaluated",
      allowCorridorMerging: model.context.settings.routing.allowCorridorMerging,
    },
  });
}
