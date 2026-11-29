import type { ConnectorDirection, ConnectorKind, Rotation } from "../../types";
import type { GenerationContext } from "../context";
import type {
  RoomCompositionPlan,
  CompositionFailureStatus,
} from "../composition/types";
import type { DungeonGraphPlan, GeneratedConnectionType } from "../graph/types";
import type { GenerationWorkBudget } from "../workBudget";
import type { GenerationDiagnostic } from "../preflight";
export const ROOM_PLACEMENT_VERSION = "room-placement-v1";
export const PLACEMENT_SCHEMA_VERSION = "1.0.0";
export const PLACEMENT_LIMITS = {
  diagnostics: 100,
  restarts: 8,
  roomOrderWidth: 3,
  coordinatesPerVariant: 96,
  anchorRooms: 8,
  anchorPairs: 16,
  randomCoordinates: 12,
  pairCandidates: 100000,
  planBytes: 20 * 1024 * 1024,
  debugBytes: 2 * 1024 * 1024,
} as const;
export interface GridPoint {
  x: number;
  y: number;
}
/** Integer cell bounds with width/height; right and bottom are exclusive. */
export interface GridBounds extends GridPoint {
  w: number;
  h: number;
}
export interface MapBounds {
  width: number;
  height: number;
}
export interface PlacementWorldConnector {
  id: string;
  roomKey: string;
  cell: GridPoint;
  boundary: GridPoint;
  outside: GridPoint;
  direction: ConnectorDirection;
  kind: ConnectorKind;
  width: number;
  connectionTypes: GeneratedConnectionType[];
  availability: "free" | "out-of-bounds" | "self-blocked" | "blocked-by-room";
  blockedByRoomKey?: string;
}
export interface GeneratedRoomPlacement {
  roomKey: string;
  roomThemeId: string | null;
  pieceId: string;
  rotation: Rotation;
  x: number;
  y: number;
  bounds: GridBounds;
  cells: GridPoint[];
  connectors: PlacementWorldConnector[];
}
export interface ConnectorPairCandidate {
  sourceConnectorId: string;
  targetConnectorId: string;
  distanceLowerBound: number;
  direct: boolean;
  routingFeasibility: "potentially-reachable" | "not-evaluated";
}
export interface PlannedConnectionCandidates {
  edgeKey: string;
  sourceRoomKey: string;
  targetRoomKey: string;
  type: GeneratedConnectionType;
  candidates: ConnectorPairCandidate[];
}
export interface ReferenceConnectorAssignment {
  edgeKey: string;
  sourceConnectorId: string;
  targetConnectorId: string;
}
export interface PlacementStatistics {
  roomCount: number;
  occupiedRoomCells: number;
  occupiedBoundingWidth: number;
  occupiedBoundingHeight: number;
  occupiedBoundingArea: number;
  roomOccupancyRatio: number;
  mapOccupancyRatio: number;
  averageConnectionLowerBound: number;
  maximumConnectionLowerBound: number;
  availableConnectorCount: number;
  blockedConnectorCount: number;
  connectorPairCandidateCount: number;
}
export interface PlacementConstraintEvaluation {
  allRoomsPlaced: true;
  collisionFree: true;
  roomClearanceCells: number;
  occupiedCellLimitSatisfied: true;
  individualEdgeCandidates: "verified";
  roomConnectorMatching: "feasible";
  globalConnectorPairAssignment: "feasible";
  referenceAssignment: "non-binding";
  freeSpaceConnectivity: "checked";
  corridorLength: "lower-bounds-only";
  routing: "not-evaluated";
  simultaneousRoutes: "not-evaluated";
  maxTotalCorridorCells: "not-evaluated";
  allowCorridorMerging: boolean;
}
export interface RoomPlacementPlan {
  schemaVersion: typeof PLACEMENT_SCHEMA_VERSION;
  placementVersion: typeof ROOM_PLACEMENT_VERSION;
  inputFingerprint: GenerationContext["recipe"]["inputFingerprint"];
  compositionIdentity: string;
  graphIdentity: string;
  execution: {
    seed: string;
    randomVersion: GenerationContext["recipe"]["randomVersion"];
    generatorVersion: string;
    compositionVersion: RoomCompositionPlan["compositionVersion"];
    graphVersion: DungeonGraphPlan["graphVersion"];
    compositionAttemptIndex: number;
    graphAttemptIndex: number;
    placementAttemptIndex: number;
  };
  mapBounds: MapBounds;
  rooms: GeneratedRoomPlacement[];
  connections: PlannedConnectionCandidates[];
  referenceAssignment: ReferenceConnectorAssignment[];
  occupiedBounds: GridBounds;
  statistics: PlacementStatistics;
  constraintEvaluation: PlacementConstraintEvaluation;
}
export interface RoomPlacementOptions {
  attemptIndex?: number;
  budget?: GenerationWorkBudget;
  signal?: Pick<AbortSignal, "aborted">;
}
export interface PlacementMetrics {
  attempts: number;
  searchNodes: number;
  placementCandidateEvaluations: number;
  pieceEvaluations: number;
  rotationEvaluations: number;
  coordinateEvaluations: number;
  geometryPreparations: number;
  collisionChecks: number;
  clearanceChecks: number;
  connectorChecks: number;
  connectorMatchingEvaluations: number;
  connectorPairEvaluations: number;
  connectorAssignmentSearchNodes: number;
  floodFillEvaluations: number;
  floodFillVisitedCells: number;
  backtrackSteps: number;
  prunedBranches: number;
  workUnits: number;
  upstreamValidationUnits: number;
  randomWords: number;
  suppressedDiagnostics: number;
}
export interface PlacementIssue {
  code: string;
  message: string;
  context?: Record<string, string | number>;
}
export type RoomPlacementResult =
  | {
      status: "success";
      plan: RoomPlacementPlan;
      diagnostics: GenerationDiagnostic[];
      metrics: PlacementMetrics;
    }
  | {
      status: CompositionFailureStatus;
      diagnostics: GenerationDiagnostic[];
      metrics: PlacementMetrics;
    };
export interface PlacementValidationResult {
  valid: boolean;
  diagnostics: GenerationDiagnostic[];
  metrics: PlacementMetrics;
}
export type PlacementTick = (units?: number) => void;
