import type { GenerationContext } from "../context";
import type { GenerationWorkBudget } from "../workBudget";
import type { GenerationDiagnostic } from "../preflight";
import type { RoomCompositionPlan } from "../composition";
import type { DungeonGraphPlan } from "../graph";
import type { RoomPlacementPlan } from "../placement";
import type { CorridorPlan } from "../corridors";
import type { FactionTerritoryPlan } from "../factions";
import type { EncounterEntityPlan } from "../encounters";
import type { ScenarioPlan } from "../scenario";
export const INTEGRATED_GENERATION_VERSION = "integrated-dungeon-generation-v1";
export const INTEGRATED_RETRY_VERSION = "integrated-retry-v1";
export const INTEGRATED_BUDGET_VERSION = "integrated-budget-v1";
export const GENERATION_STAGES = [
  "composition",
  "graph",
  "placement",
  "routing",
  "faction",
  "encounter-entity",
  "scenario",
] as const;
export type GeneratorStage = (typeof GENERATION_STAGES)[number];
export type IntegratedStage =
  | GeneratorStage
  | "integrated-validation"
  | "document-assembly"
  | "document-validation";
export type GenerationStatus =
  | "success"
  | "invalid-input"
  | "proven-impossible"
  | "search-exhausted"
  | "budget-exceeded"
  | "cancelled"
  | "validation-failed";
export interface GenerationPlans {
  composition: RoomCompositionPlan;
  graph: DungeonGraphPlan;
  placement: RoomPlacementPlan;
  routing: CorridorPlan;
  faction: FactionTerritoryPlan;
  "encounter-entity": EncounterEntityPlan;
  scenario: ScenarioPlan;
}
export type StagePlan = GenerationPlans[GeneratorStage];
export type GenerationAttemptPath = Record<GeneratorStage, number>;
export interface IntegratedGenerationStatistics {
  roomCount: number;
  occupiedRoomCells: number;
  logicalEdges: number;
  corridorCells: number;
  sharedCorridorCells: number;
  secretConnections: number;
  factions: number;
  controlledRooms: number;
  contestedRooms: number;
  unclaimedRooms: number;
  encounters: number;
  entityGroups: number;
  quantity: number;
  objectives: number;
  clues: number;
}
export interface IntegratedDungeonPlan {
  schemaVersion: "1.0.0";
  generatorVersion: typeof INTEGRATED_GENERATION_VERSION;
  retryVersion: typeof INTEGRATED_RETRY_VERSION;
  budgetVersion: typeof INTEGRATED_BUDGET_VERSION;
  recipeIdentity: string;
  inputFingerprint: GenerationContext["recipe"]["inputFingerprint"];
  plans: GenerationPlans;
  selectedAttempts: GenerationAttemptPath;
  statistics: IntegratedGenerationStatistics;
}
export interface GenerationProgressEvent {
  stage: IntegratedStage;
  phase:
    | "started"
    | "progress"
    | "succeeded"
    | "failed"
    | "retrying"
    | "cancelled";
  attemptPath: GenerationAttemptPath;
  workUnits: number;
  totalWorkBudget: number;
  successfulStages: number;
  messageCode?: string;
}
export interface IntegratedGenerationOptions {
  budget?: GenerationWorkBudget;
  signal?: Pick<AbortSignal, "aborted">;
  onProgress?: (event: Readonly<GenerationProgressEvent>) => void;
}
export interface StageReport {
  stage: IntegratedStage;
  attemptPath: GenerationAttemptPath;
  inputIdentity: string;
  outputIdentity?: string;
  status: GenerationStatus;
  allocatedWorkUnits: number;
  consumedWorkUnits: number;
  diagnosticCodes: string[];
  reusedCheckpoints: GeneratorStage[];
}
export interface RetryRecord {
  failedStage: GeneratorStage;
  retryStage: GeneratorStage;
  previousAttempt: GenerationAttemptPath;
  nextAttempt: GenerationAttemptPath;
  reasonCode: string;
  remainingWorkUnits: number;
  invalidatedStages: GeneratorStage[];
}
export interface GenerationReport {
  audience: "gm";
  generatorVersion: typeof INTEGRATED_GENERATION_VERSION;
  retryVersion: typeof INTEGRATED_RETRY_VERSION;
  budgetVersion: typeof INTEGRATED_BUDGET_VERSION;
  recipeIdentity: string;
  status: GenerationStatus;
  stages: StageReport[];
  retries: RetryRecord[];
  diagnostics: GenerationDiagnostic[];
  budget: {
    limit: number;
    used: number;
    remaining: number;
    failedAttempts: number;
    successfulAttempts: number;
    control: number;
  };
  checkpointReuseCount: number;
  suppressedDiagnostics: number;
  observerErrors: number;
}
export type IntegratedGenerationResult =
  | { status: "success"; plan: IntegratedDungeonPlan; report: GenerationReport }
  | { status: Exclude<GenerationStatus, "success">; report: GenerationReport };
export interface IntegratedValidationResult {
  valid: boolean;
  status: GenerationStatus;
  diagnostics: GenerationDiagnostic[];
  workUnits: number;
}
export type StageAdapterResult =
  | {
      status: "success";
      plan: StagePlan;
      diagnostics: GenerationDiagnostic[];
      metrics: { workUnits: number };
    }
  | {
      status: Exclude<GenerationStatus, "success">;
      diagnostics: GenerationDiagnostic[];
      metrics: { workUnits: number };
    };
/** Internal adapter seam for control-flow tests; production always uses the actual stage registry. */
export type StageExecutor = (
  stage: GeneratorStage,
  context: GenerationContext,
  plans: Partial<GenerationPlans>,
  options: {
    attemptIndex: number;
    budget: GenerationWorkBudget;
    signal?: Pick<AbortSignal, "aborted">;
  },
) => Promise<StageAdapterResult>;
