import { MAX_EXPLORED_NODES } from "../../../editor/connectors/routing/aStarRouter";
import { MAX_CORRIDOR_CELLS } from "../../../editor/connectors/corridor/corridorGeometry";
import { MAX_TOTAL_CORRIDOR_CELLS } from "../../../editor/connectors/corridor/connectionScene";
import type { GenerationContext } from "../context";
import type { GenerationWorkBudget } from "../workBudget";
import type { GenerationDiagnostic } from "../preflight";
import type { CompositionFailureStatus } from "../composition/types";
import type { GeneratedConnectionType } from "../graph/types";
import type { GridPoint, MapBounds } from "../placement/types";
import type { CorridorNetworkCell } from "../../../editor/connectors/corridor/corridorNetwork";
export const CORRIDOR_GENERATION_VERSION = "corridor-generation-v1";
export const CORRIDOR_SCHEMA_VERSION = "1.0.0";
export const ROUTING_LIMITS = {
  restarts: 6,
  edgeOrderWidth: 3,
  pathsPerPair: 8,
  searchesPerPair: 24,
  avoidancesPerPath: 5,
  avoidanceQueue: 64,
  aStarNodes: MAX_EXPLORED_NODES,
  pathCells: MAX_CORRIDOR_CELLS,
  networkCells: MAX_TOTAL_CORRIDOR_CELLS,
  pathCellReferences: 262144,
  diagnostics: 100,
  planBytes: 20 * 1024 * 1024,
  debugBytes: 2 * 1024 * 1024,
} as const;
export type CorridorLayer = "normal" | "secret";
export interface RoutedConnection {
  edgeKey: string;
  sourceRoomKey: string;
  sourceConnectorId: string;
  targetRoomKey: string;
  targetConnectorId: string;
  type: GeneratedConnectionType;
  geometry: { kind: "direct" } | { kind: "corridor-path"; cells: GridPoint[] };
}
export interface CorridorOpening {
  edgeKey: string;
  roomKey: string;
  connectorId: string;
  cell: GridPoint;
  directionMask: number;
  layer: CorridorLayer;
}
export interface GeneratedCorridorNetwork {
  cells: (CorridorNetworkCell & { layer: CorridorLayer })[];
  openings: CorridorOpening[];
}
export interface PhysicalRoomAdjacency {
  sourceRoomKey: string;
  targetRoomKey: string;
  via: "direct" | "corridor-network";
  visibility: "normal" | "secret-dependent";
  logical: boolean;
  forbiddenRuleIds: string[];
}
export interface CorridorStatistics {
  roomCount: number;
  logicalEdgeCount: number;
  routedEdgeCount: number;
  directConnectionCount: number;
  normalConnectionCount: number;
  secretConnectionCount: number;
  totalPathCellCount: number;
  uniqueCorridorCellCount: number;
  normalCorridorCellCount: number;
  secretCorridorCellCount: number;
  sharedCorridorCellCount: number;
  maxPathLength: number;
  averagePathLength: number;
  totalTurns: number;
  junctionCount: number;
  normalPhysicallyConnected: boolean;
  additionalPhysicalAdjacencyCount: number;
  forbiddenThemePhysicalAdjacencyCount: number;
  reuseRatio: number;
}
export interface CorridorConstraintEvaluation {
  allLogicalEdgesRouted: true;
  connectorAssignments: "verified";
  roomCollisionFree: true;
  pathLengths: "verified";
  totalCorridorCells: "verified";
  allowCorridorMerging: boolean;
  secretSeparation: "verified";
  directionMasks: "verified";
  normalPhysicalConnectivity: "verified";
  network: "rebuilt-from-paths";
  documentApplication: "not-evaluated";
}
export interface CorridorPlan {
  schemaVersion: typeof CORRIDOR_SCHEMA_VERSION;
  routingVersion: typeof CORRIDOR_GENERATION_VERSION;
  inputFingerprint: GenerationContext["recipe"]["inputFingerprint"];
  compositionIdentity: string;
  graphIdentity: string;
  placementIdentity: string;
  execution: {
    seed: string;
    randomVersion: GenerationContext["recipe"]["randomVersion"];
    generatorVersion: string;
    compositionVersion: string;
    graphVersion: string;
    placementVersion: string;
    compositionAttemptIndex: number;
    graphAttemptIndex: number;
    placementAttemptIndex: number;
    routingAttemptIndex: number;
  };
  mapBounds: MapBounds;
  connections: RoutedConnection[];
  network: GeneratedCorridorNetwork;
  physicalAdjacency: PhysicalRoomAdjacency[];
  statistics: CorridorStatistics;
  constraintEvaluation: CorridorConstraintEvaluation;
}
export interface CorridorGenerationOptions {
  attemptIndex?: number;
  budget?: GenerationWorkBudget;
  signal?: Pick<AbortSignal, "aborted">;
}
export interface CorridorGenerationMetrics {
  attempts: number;
  searchNodes: number;
  connectorPairEvaluations: number;
  pathSearches: number;
  aStarExpandedNodes: number;
  neighborEvaluations: number;
  priorityQueueOperations: number;
  alternativePathsGenerated: number;
  failedPathSearches: number;
  limitedPathSearches: number;
  rerouteCount: number;
  releasedRouteCount: number;
  connectorReassignments: number;
  connectorMatchingEvaluations: number;
  backtrackSteps: number;
  floodFillVisitedCells: number;
  networkRebuilds: number;
  prunedBranches: number;
  workUnits: number;
  upstreamValidationUnits: number;
  randomWords: number;
  suppressedDiagnostics: number;
}
export interface RoutingIssue {
  code: string;
  message: string;
  context?: Record<string, string | number>;
}
export type CorridorGenerationResult =
  | {
      status: "success";
      plan: CorridorPlan;
      diagnostics: GenerationDiagnostic[];
      metrics: CorridorGenerationMetrics;
    }
  | {
      status: CompositionFailureStatus;
      diagnostics: GenerationDiagnostic[];
      metrics: CorridorGenerationMetrics;
    };
export interface CorridorValidationResult {
  valid: boolean;
  diagnostics: GenerationDiagnostic[];
  metrics: CorridorGenerationMetrics;
}
export type RoutingTick = (units?: number) => void;
export type { GridPoint, MapBounds, GeneratedConnectionType };
