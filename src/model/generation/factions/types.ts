import type { GenerationContext } from "../context";
import type { GenerationWorkBudget } from "../workBudget";
import type { GenerationDiagnostic } from "../preflight";
import type { CompositionFailureStatus } from "../composition/types";
import type { FactionRelation } from "../../factionState";
import type { CorridorPlan } from "../corridors/types";
export const FACTION_GENERATION_VERSION = "faction-generation-v1";
export const FACTION_SCHEMA_VERSION = "1.0.0";
export const FACTION_LIMITS = {
  diagnostics: 100,
  planBytes: 4 * 1024 * 1024,
  repairPasses: 2,
} as const;
export interface PlannedFaction {
  key: string;
  factionDefinitionId: string;
  territorySeedRoomKeys: string[];
  headquartersRoomKey: string | null;
}
export interface PlannedFactionRelation {
  sourceFactionKey: string;
  targetFactionKey: string;
  relation: FactionRelation["kind"];
}
export type PlannedRoomControl =
  | { roomKey: string; status: "unclaimed" }
  | { roomKey: string; status: "controlled"; controllerFactionKey: string }
  | { roomKey: string; status: "contested"; contenderFactionKeys: string[] };
export interface TerritoryEdge {
  sourceRoomKey: string;
  targetRoomKey: string;
  distance: number;
  via: "direct" | "corridor-network";
}
export interface TerritoryGraph {
  vertices: {
    roomKey: string;
    roomThemeId: string | null;
    occupiedCellCount: number;
    normalDegree: number;
  }[];
  edges: TerritoryEdge[];
  distanceModel: "one-plus-normal-corridor-cells-v1";
}
export interface TerritoryFrontier extends TerritoryEdge {
  sourceFactionKeys: string[];
  targetFactionKeys: string[];
  kind: "faction-boundary" | "contested-boundary" | "unclaimed-boundary";
  relation: FactionRelation["kind"] | null;
}
export interface PerFactionTerritoryStatistics {
  factionKey: string;
  controlledRoomCount: number;
  controlledRoomCellCount: number;
  contestedRoomCount: number;
  contestedRoomCellCount: number;
  territoryComponentCount: number;
  componentsWithContested: number;
  frontierCount: number;
  averageSeedDistance: number | null;
  maxSeedDistance: number | null;
  unreachableControlledRoomCount: number;
  headquartersRoomKey: string | null;
}
export interface FactionTerritoryStatistics {
  factionCount: number;
  roomCount: number;
  controlledRoomCount: number;
  contestedRoomCount: number;
  unclaimedRoomCount: number;
  controlledRoomCellCount: number;
  contestedRoomCellCount: number;
  unclaimedRoomCellCount: number;
  contestedParticipationCount: number;
  frontierCount: number;
  hostileFrontierCount: number;
  additionalPhysicalAdjacencyCount: number;
  controlledRoomCountSpread: number;
  factionStatistics: PerFactionTerritoryStatistics[];
}
export interface FactionTerritoryPlan {
  schemaVersion: typeof FACTION_SCHEMA_VERSION;
  factionGenerationVersion: typeof FACTION_GENERATION_VERSION;
  inputFingerprint: GenerationContext["recipe"]["inputFingerprint"];
  compositionIdentity: string;
  graphIdentity: string;
  placementIdentity: string;
  corridorIdentity: string;
  execution: CorridorPlan["execution"] & {
    factionGenerationVersion: string;
    factionAttemptIndex: number;
  };
  factions: PlannedFaction[];
  relations: PlannedFactionRelation[];
  roomControls: PlannedRoomControl[];
  territoryGraph: TerritoryGraph;
  frontiers: TerritoryFrontier[];
  statistics: FactionTerritoryStatistics;
  constraintEvaluation: {
    enabled: boolean;
    factionCount: "verified";
    eligibility: "verified";
    distinctControlledSeeds: "verified";
    completeRoomControls: "verified";
    unclaimedAllowed: boolean;
    contestedAllowed: boolean;
    normalPhysicalAdjacency: "verified";
    connectivity: "soft";
    relations: "unknown-no-definition-rules";
    documentApplication: "not-evaluated";
  };
}
export interface FactionGenerationOptions {
  attemptIndex?: number;
  budget?: GenerationWorkBudget;
  signal?: Pick<AbortSignal, "aborted">;
}
export interface FactionGenerationMetrics {
  attempts: number;
  factionCandidateEvaluations: number;
  factionSelectionAttempts: number;
  eligibilityEvaluations: number;
  seedCandidateEvaluations: number;
  seedAssignmentAttempts: number;
  matchingEvaluations: number;
  graphVisitedVertices: number;
  graphVisitedEdges: number;
  expansionCandidates: number;
  roomAssignmentAttempts: number;
  territoryRepairs: number;
  backtrackSteps: number;
  prunedBranches: number;
  workUnits: number;
  upstreamValidationUnits: number;
  randomWords: number;
  suppressedDiagnostics: number;
}
export interface FactionIssue {
  code: string;
  message: string;
  context?: Record<string, string | number>;
}
export type FactionGenerationResult =
  | {
      status: "success";
      plan: FactionTerritoryPlan;
      diagnostics: GenerationDiagnostic[];
      metrics: FactionGenerationMetrics;
    }
  | {
      status: CompositionFailureStatus;
      diagnostics: GenerationDiagnostic[];
      metrics: FactionGenerationMetrics;
    };
export interface FactionTerritoryValidationResult {
  valid: boolean;
  diagnostics: GenerationDiagnostic[];
  metrics: FactionGenerationMetrics;
}
