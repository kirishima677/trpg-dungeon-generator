export { generateRoomComposition, compositionStreamPath } from "./generator";
export { validateRoomCompositionPlan } from "./validation";
export {
  ROOM_COMPOSITION_VERSION,
  COMPOSITION_SCHEMA_VERSION,
  COMPOSITION_LIMITS,
} from "./types";
export type {
  PlannedConnector,
  PlannedPieceCandidate,
  PlannedPieceVariant,
  PlannedRequiredContent,
  PlannedRoom,
  PlannedRoomCapabilities,
  RoomSelectionReason,
  ResolvedAdjacencyRequirement,
  CompositionTopologyFeasibility,
  RoomCompositionPlan,
  RoomCompositionOptions,
  RoomCompositionResult,
  RoomCompositionMetrics,
  RoomCompositionStatistics,
  RoomCompositionValidationResult,
} from "./types";
