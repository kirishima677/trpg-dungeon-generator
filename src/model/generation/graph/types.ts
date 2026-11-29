import type { ConnectionType } from "../../types";
import type {
  PlannedPieceCandidate,
  RoomCompositionPlan,
  CompositionFailureStatus,
} from "../composition/types";
import type { GenerationDiagnostic } from "../preflight";
import type { GenerationRecipe, InputFingerprint } from "../recipe";
import type { GenerationWorkBudget } from "../workBudget";
export const DUNGEON_GRAPH_VERSION = "dungeon-graph-v1";
export const GRAPH_SCHEMA_VERSION = "1.0.0";
export const GRAPH_LIMITS = {
  diagnostics: 100,
  matchingCache: 4096,
  memoStates: 10000,
  planBytes: 20 * 1024 * 1024,
  debugBytes: 2 * 1024 * 1024,
  distanceVertices: 50,
} as const;
export type GeneratedConnectionType = Extract<
  ConnectionType,
  "corridor" | "door" | "secret"
>;
export const GRAPH_CONNECTION_TYPES: readonly GeneratedConnectionType[] = [
  "corridor",
  "door",
  "secret",
];
export type GraphEdgeReason =
  | "required-adjacency"
  | "connectivity"
  | "additional-connection";
export interface GraphEdge {
  key: string;
  sourceRoomKey: string;
  targetRoomKey: string;
  type: GeneratedConnectionType;
  reason: GraphEdgeReason;
  generationIndex: number;
  satisfiedAdjacencyRuleIds: string[];
}
export interface GraphVertex {
  roomKey: string;
  roomThemeId: string | null;
  degree: number;
  normalDegree: number;
  secretDegree: number;
  neighborRoomKeys: string[];
  normalNeighborRoomKeys: string[];
  eligiblePieceCandidates: PlannedPieceCandidate[];
}
export interface GraphStatistics {
  vertexCount: number;
  edgeCount: number;
  normalEdgeCount: number;
  secretEdgeCount: number;
  connectedComponentCount: number;
  normalConnectedComponentCount: number;
  independentCycleCount: number;
  normalIndependentCycleCount: number;
  minDegree: number;
  maxDegree: number;
  averageDegree: number;
  leafCount: number;
  normalLeafCount: number;
  branchingVertexCount: number;
  normalBranchingVertexCount: number;
  degreeDistribution: { degree: number; count: number }[];
  normalDegreeDistribution: { degree: number; count: number }[];
  bridgeCount: number;
  articulationPointCount: number;
  normalBridgeCount: number;
  normalArticulationPointCount: number;
  distanceStatus: "computed" | "omitted-for-size" | "disconnected";
  diameter?: number;
  normalDiameter?: number;
  averageShortestPathLength?: number;
  normalAverageShortestPathLength?: number;
}
export interface GraphConstraintEvaluation {
  normalConnected: true;
  requiredDemands: {
    ruleId: string;
    sourceRoomKey: string;
    satisfiedByEdgeKeys: string[];
  }[];
  forbiddenViolationCount: 0;
  connectorAssignmentsFeasible: true;
  minimumOccupiedCells: number;
  maximumOccupiedCells: number;
  additionalConnectionCount: number;
  physicalPlacement: "not-evaluated";
  routing: "not-evaluated";
}
export interface GraphTopologySummary {
  requestedStyle: string;
  score: number;
  preferredEdgeCount: number;
  discouragedEdgeCount: number;
  additionalConnectionTarget: number;
  optimization: "first-valid";
}
export interface DungeonGraphPlan {
  schemaVersion: typeof GRAPH_SCHEMA_VERSION;
  graphVersion: typeof DUNGEON_GRAPH_VERSION;
  inputFingerprint: InputFingerprint;
  compositionIdentity: string;
  execution: {
    seed: string;
    randomVersion: GenerationRecipe["randomVersion"];
    generatorVersion: string;
    compositionVersion: RoomCompositionPlan["compositionVersion"];
    compositionAttemptIndex: number;
    graphAttemptIndex: number;
  };
  vertices: GraphVertex[];
  edges: GraphEdge[];
  topology: GraphTopologySummary;
  statistics: GraphStatistics;
  constraintEvaluation: GraphConstraintEvaluation;
}
export interface DungeonGraphOptions {
  attemptIndex?: number;
  budget?: GenerationWorkBudget;
  signal?: Pick<AbortSignal, "aborted">;
}
export interface GraphGenerationMetrics {
  attempts: number;
  searchNodes: number;
  potentialEdgeCount: number;
  edgeEvaluations: number;
  connectorMatchingEvaluations: number;
  matchingCacheHits: number;
  connectivityEvaluations: number;
  backtrackSteps: number;
  prunedBranches: number;
  memoHits: number;
  validGraphCount: number;
  workUnits: number;
  compositionValidationUnits: number;
  randomWords: number;
  suppressedDiagnostics: number;
}
export interface GraphIssue {
  code: string;
  message: string;
  context?: Record<string, string | number>;
}
export type DungeonGraphResult =
  | {
      status: "success";
      plan: DungeonGraphPlan;
      diagnostics: GenerationDiagnostic[];
      metrics: GraphGenerationMetrics;
    }
  | {
      status: CompositionFailureStatus;
      diagnostics: GenerationDiagnostic[];
      metrics: GraphGenerationMetrics;
    };
export interface GraphValidationResult {
  valid: boolean;
  diagnostics: GenerationDiagnostic[];
  metrics: GraphGenerationMetrics;
}
export type GraphTick = (units?: number) => void;
