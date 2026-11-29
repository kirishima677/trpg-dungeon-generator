export { generateFactionTerritories } from "./generator";
export { validateFactionTerritoryPlan } from "./validation";
export { factionStreamPath } from "./search";
export { permitsUnthemedRoom } from "./model";
export {
  FACTION_GENERATION_VERSION,
  FACTION_SCHEMA_VERSION,
  FACTION_LIMITS,
} from "./types";
export type {
  FactionTerritoryPlan,
  PlannedFaction,
  PlannedFactionRelation,
  PlannedRoomControl,
  TerritoryGraph,
  TerritoryEdge,
  TerritoryFrontier,
  FactionTerritoryStatistics,
  PerFactionTerritoryStatistics,
  FactionGenerationOptions,
  FactionGenerationResult,
  FactionGenerationMetrics,
  FactionTerritoryValidationResult,
} from "./types";
export {
  exportFactionDebugJson,
  renderFactionTerritorySvg,
} from "./debugExport";
