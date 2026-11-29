import type { GenerationContext } from "../context";
import type { CompositionModel } from "./candidates";
import type { CompositionSlot } from "./state";
import type { CompositionEvaluation } from "./feasibility";
import { roomKey } from "./feasibility";
import { deepFreeze } from "../canonical";
import { COMPOSITION_SCHEMA_VERSION, ROOM_COMPOSITION_VERSION } from "./types";
import type {
  PlannedRoom,
  RoomCompositionPlan,
  RoomCompositionStatistics,
} from "./types";
export function finalizeComposition(
  context: GenerationContext,
  model: CompositionModel,
  slots: readonly CompositionSlot[],
  evaluation: CompositionEvaluation,
  attemptIndex: number,
): RoomCompositionPlan {
  const rooms: PlannedRoom[] = slots.map((slot, i) => ({
    key: roomKey(i),
    roomThemeId: slot.candidate.roomThemeId,
    reason: structuredClone(slot.reason),
    origin:
      slot.reason.type === "minimum-count"
        ? "required"
        : slot.reason.type === "required-adjacency"
          ? "required-adjacency"
          : slot.candidate.roomThemeId === null
            ? "unthemed"
            : "weighted-selection",
    ...(slot.reason.type === "minimum-count"
      ? { requiredRuleId: slot.reason.ruleId }
      : {}),
    pieceCandidates: evaluation.pieces[i],
    requiredContents: slot.candidate.requiredContents,
    capabilities: evaluation.capabilities[i],
  }));
  const counts = new Map<string | null, number>(),
    keys = new Map<string | null, string[]>();
  for (const room of rooms) {
    counts.set(room.roomThemeId, (counts.get(room.roomThemeId) ?? 0) + 1);
    const list = keys.get(room.roomThemeId) ?? [];
    list.push(room.key);
    keys.set(room.roomThemeId, list);
  }
  const statistics: RoomCompositionStatistics = {
    roomCount: rooms.length,
    requiredRoomCount: rooms.filter((r) => r.reason.type === "minimum-count")
      .length,
    adjacencyRequiredRoomCount: rooms.filter(
      (r) => r.reason.type === "required-adjacency",
    ).length,
    weightedRoomCount: rooms.filter(
      (r) => r.reason.type === "weighted-selection",
    ).length,
    unthemedRoomCount: rooms.filter((r) => r.roomThemeId === null).length,
    roomThemeCounts: model.candidates
      .map((c) => ({
        roomThemeId: c.roomThemeId,
        count: counts.get(c.roomThemeId) ?? 0,
      }))
      .filter((c) => c.count > 0),
    minimumOccupiedCells: rooms.reduce(
      (n, r) => n + r.capabilities.minOccupiedCells,
      0,
    ),
    maximumOccupiedCells: rooms.reduce(
      (n, r) => n + r.capabilities.maxOccupiedCells,
      0,
    ),
    maximumConnectorEndpoints: rooms.reduce(
      (n, r) => n + r.capabilities.maxDegree,
      0,
    ),
    requiredEntityCount: rooms.reduce(
      (n, r) => n + r.requiredContents.length,
      0,
    ),
  };
  return deepFreeze({
    schemaVersion: COMPOSITION_SCHEMA_VERSION,
    compositionVersion: ROOM_COMPOSITION_VERSION,
    inputFingerprint: { ...context.recipe.inputFingerprint },
    execution: {
      seed: context.recipe.seed,
      randomVersion: { ...context.recipe.randomVersion },
      generatorVersion: context.recipe.generatorVersion,
      attemptIndex,
    },
    roomCount: rooms.length,
    rooms,
    adjacencyRequirements: model.rules.map((r) => ({
      ruleId: r.id,
      relation: r.relation,
      sourceRoomKeys: keys.get(r.sourceRoomThemeId) ?? [],
      targetRoomKeys: keys.get(r.targetRoomThemeId) ?? [],
      allowSelfConnection: false as const,
      ...(r.preferenceWeight === undefined
        ? {}
        : { preferenceWeight: r.preferenceWeight }),
    })),
    topologyFeasibility: evaluation.topology,
    statistics,
  });
}
