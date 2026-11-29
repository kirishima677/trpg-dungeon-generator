export { generateRoomPlacement, placementStreamPath } from "./generator";
export { validateRoomPlacementPlan } from "./validation";
export { PlacementOccupancyGrid } from "./occupancy";
export { preparePlacementVariant, placePreparedVariant } from "./model";
export {
  connectorDistanceLowerBound,
  FreeSpaceConnectivity,
} from "./connectors";
export {
  findConnectorAssignment,
  isReferenceAssignmentValid,
} from "./assignment";
export { renderRoomPlacementSvg } from "./debugExport";
export type { PlacementSvgOptions } from "./debugExport";
export {
  ROOM_PLACEMENT_VERSION,
  PLACEMENT_SCHEMA_VERSION,
  PLACEMENT_LIMITS,
} from "./types";
export type {
  RoomPlacementPlan,
  RoomPlacementOptions,
  RoomPlacementResult,
  PlacementValidationResult,
  PlacementMetrics,
  GeneratedRoomPlacement,
  PlacementWorldConnector,
  PlannedConnectionCandidates,
  ConnectorPairCandidate,
  ReferenceConnectorAssignment,
  PlacementStatistics,
  PlacementConstraintEvaluation,
  MapBounds,
  GridPoint,
  GridBounds,
} from "./types";
