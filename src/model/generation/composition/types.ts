import type {
  Rotation,
  ConnectorDirection,
  ConnectorKind,
  ConnectionType,
} from "../../types";
import type { ContentKind } from "../../content";
import type { GenerationRecipe, InputFingerprint } from "../recipe";
import type { GenerationDiagnostic } from "../preflight";
import type { GenerationWorkBudget } from "../workBudget";
export const ROOM_COMPOSITION_VERSION = "room-composition-v1";
export const COMPOSITION_SCHEMA_VERSION = "1.0.0";
export const COMPOSITION_LIMITS = {
  diagnostics: 100,
  inputDiagnostics: 20,
  memoStates: 10_000,
  planBytes: 20 * 1024 * 1024,
} as const;
export interface PlannedConnector {
  id: string;
  position: { x: number; y: number };
  direction: ConnectorDirection;
  kind: ConnectorKind;
  connectionTypes: ConnectionType[];
}
export interface PlannedPieceVariant {
  rotation: Rotation;
  boundingWidth: number;
  boundingHeight: number;
  connectorCapacity: number;
  normalConnectorCapacity: number;
  connectors: PlannedConnector[];
}
export interface PlannedPieceCandidate {
  pieceId: string;
  weight: number;
  occupiedCellCount: number;
  variants: PlannedPieceVariant[];
}
export interface PlannedRequiredContent {
  requiredEntryId: string;
  contentId: string;
  kind: ContentKind;
  quantity: number;
}
export interface PlannedRoomCapabilities {
  minOccupiedCells: number;
  maxOccupiedCells: number;
  minConnectorCapacity: number;
  maxConnectorCapacity: number;
  maxDegree: number;
  maxNormalDegree: number;
  supportedRotations: Rotation[];
}
export type RoomSelectionReason =
  | { type: "minimum-count"; ruleId: string }
  | { type: "required-adjacency"; ruleIds: string[] }
  | { type: "weighted-selection" };
export interface PlannedRoom {
  key: string;
  roomThemeId: string | null;
  origin: "required" | "required-adjacency" | "weighted-selection" | "unthemed";
  requiredRuleId?: string;
  reason: RoomSelectionReason;
  pieceCandidates: PlannedPieceCandidate[];
  requiredContents: PlannedRequiredContent[];
  capabilities: PlannedRoomCapabilities;
}
export interface ResolvedAdjacencyRequirement {
  ruleId: string;
  relation: "required" | "forbidden" | "preferred" | "discouraged";
  sourceRoomKeys: string[];
  targetRoomKeys: string[];
  allowSelfConnection: false;
  preferenceWeight?: number;
}
export interface CompositionTopologyFeasibility {
  status: "necessary-conditions-satisfied";
  minimumRequiredEdges: number;
  minimumRequiredEndpoints: number;
  minimumNormalEndpoints: number;
  requiredAdjacencyEdgeLowerBound: number;
  availableEndpointUpperBound: number;
  availableNormalEndpointUpperBound: number;
  potentialEdgeCount: number;
  additionalConnectionUpperBoundNecessary: number;
  roomDegrees: {
    roomKey: string;
    minimumDegree: number;
    maxDegree: number;
    maxNormalDegree: number;
  }[];
  physicalPlacement: "not-evaluated";
  graphRealization: "not-evaluated";
}
export interface RoomCompositionStatistics {
  roomCount: number;
  requiredRoomCount: number;
  adjacencyRequiredRoomCount: number;
  weightedRoomCount: number;
  unthemedRoomCount: number;
  roomThemeCounts: { roomThemeId: string | null; count: number }[];
  minimumOccupiedCells: number;
  maximumOccupiedCells: number;
  maximumConnectorEndpoints: number;
  requiredEntityCount: number;
}
export interface RoomCompositionPlan {
  schemaVersion: typeof COMPOSITION_SCHEMA_VERSION;
  compositionVersion: typeof ROOM_COMPOSITION_VERSION;
  inputFingerprint: InputFingerprint;
  execution: {
    seed: string;
    randomVersion: GenerationRecipe["randomVersion"];
    generatorVersion: string;
    attemptIndex: number;
  };
  roomCount: number;
  rooms: PlannedRoom[];
  adjacencyRequirements: ResolvedAdjacencyRequirement[];
  topologyFeasibility: CompositionTopologyFeasibility;
  statistics: RoomCompositionStatistics;
}
export interface RoomCompositionOptions {
  attemptIndex?: number;
  budget?: GenerationWorkBudget;
  signal?: Pick<AbortSignal, "aborted">;
}
export interface RoomCompositionMetrics {
  attempts: number;
  searchNodes: number;
  candidateEvaluations: number;
  pieceVariantEvaluations: number;
  dependencyExpansions: number;
  potentialEdgeEvaluations: number;
  backtrackSteps: number;
  prunedBranches: number;
  memoHits: number;
  workUnits: number;
  randomWords: number;
  roomCountRandomWords: number;
  maximumCandidates: number;
  suppressedDiagnostics: number;
}
export type CompositionFailureStatus =
  | "invalid-input"
  | "proven-impossible"
  | "search-exhausted"
  | "budget-exceeded"
  | "cancelled";
export type RoomCompositionResult =
  | {
      status: "success";
      plan: RoomCompositionPlan;
      diagnostics: GenerationDiagnostic[];
      metrics: RoomCompositionMetrics;
    }
  | {
      status: CompositionFailureStatus;
      diagnostics: GenerationDiagnostic[];
      metrics: RoomCompositionMetrics;
    };
export interface CompositionIssue {
  code: string;
  message: string;
  context?: Record<string, string | number>;
}
export interface RoomCompositionValidationResult {
  valid: boolean;
  diagnostics: GenerationDiagnostic[];
  metrics: RoomCompositionMetrics;
}
