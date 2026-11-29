export { generateCorridors, routingStreamPath } from "./generator";
export { validateCorridorPlan } from "./validation";
export { CorridorOccupancyGrid } from "./occupancy";
export type { CorridorOccupancyCell } from "./occupancy";
export { rebuildCorridorNetwork, analyzePhysicalNetwork } from "./network";
export { routePoints } from "./geometry";
export {
  CORRIDOR_GENERATION_VERSION,
  CORRIDOR_SCHEMA_VERSION,
  ROUTING_LIMITS,
} from "./types";
export type {
  CorridorPlan,
  CorridorGenerationOptions,
  CorridorGenerationResult,
  CorridorValidationResult,
  CorridorGenerationMetrics,
  RoutedConnection,
  GeneratedCorridorNetwork,
  CorridorLayer,
  CorridorOpening,
  PhysicalRoomAdjacency,
  CorridorStatistics,
  CorridorConstraintEvaluation,
} from "./types";

export { renderCorridorDebugSvg } from "./debugExport";
export type { CorridorSvgOptions } from "./debugExport";
