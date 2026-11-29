import type { GenerationContext } from "../context";
import type { GenerationWorkBudget } from "../workBudget";
import type { GenerationDiagnostic } from "../preflight";
import type { CompositionFailureStatus } from "../composition/types";
import type { FactionTerritoryPlan } from "../factions";
import type { ContentKind } from "../../content";
import type { EntityEdits, EntityVisibility } from "../../entity";
export const ENCOUNTER_ENTITY_GENERATION_VERSION =
  "encounter-entity-generation-v1";
export const ENCOUNTER_ENTITY_SCHEMA_VERSION = "1.0.0";
export const GENERATION_ENTITY_LIMITS = {
  diagnostics: 100,
  planBytes: 12 * 1024 * 1024,
  debugBytes: 2 * 1024 * 1024,
} as const;
export interface PlannedEncounterRoleBinding {
  roleId: string;
  factionKey: string;
}
export type PlannedEntityOrigin =
  | {
      kind: "room-theme-required";
      roomThemeId: string;
      requiredEntryId: string;
    }
  | {
      kind: "encounter-entry";
      encounterKey: string;
      encounterEntryId: string;
      roleId?: string;
    }
  | {
      kind: "optional-generated";
      generationRuleKey: ContentKind;
      slotIndex: number;
    };
export interface PlannedEntity extends EntityEdits {
  key: string;
  roomKey: string;
  contentDefinitionId: string;
  kind: ContentKind;
  factionKey: string | null;
  origin: PlannedEntityOrigin;
}
export interface PlannedEncounter {
  key: string;
  roomKey: string;
  encounterTemplateId: string;
  roleBindings: PlannedEncounterRoleBinding[];
  entityKeys: string[];
  origin: { kind: "generated"; slotIndex: number };
  visibility: EntityVisibility;
  publicDescription: string;
}
export type EncounterRoomStatus =
  | "disabled"
  | "chance-missed"
  | "no-template"
  | "generated"
  | "unfilled"
  | "total-limit"
  | "capacity";
export interface EncounterRoomDecision {
  roomKey: string;
  chanceSelected: boolean;
  requested: number;
  generated: number;
  status: EncounterRoomStatus;
}
export interface OptionalContentDecision {
  roomKey: string;
  kind: ContentKind;
  chanceSelected: boolean;
  requested: number;
  generated: number;
  status:
    | "disabled"
    | "chance-missed"
    | "no-candidate"
    | "generated"
    | "capacity"
    | "candidate-shortage";
}
export interface SkippedEncounterEntry {
  encounterKey: string;
  entryId: string;
  reason: "unbound-role" | "no-candidate" | "capacity";
}
export interface PlannedRoomContentSummary {
  roomKey: string;
  encounterKeys: string[];
  requiredEntityKeys: string[];
  encounterEntityKeys: string[];
  optionalEntityKeys: string[];
  entityGroupCount: number;
  totalQuantity: number;
}
export interface EncounterEntityStatistics {
  roomCount: number;
  encounterCount: number;
  roomsWithEncounters: number;
  roomsWithEntities: number;
  requiredEntityGroupCount: number;
  encounterEntityGroupCount: number;
  optionalEntityGroupCount: number;
  totalEntityGroupCount: number;
  totalQuantity: number;
  affiliatedEntityGroupCount: number;
  unaffiliatedEntityGroupCount: number;
  chanceSelectedRoomCount: number;
  requestedEncounterCount: number;
  skippedEncounterCount: number;
  skippedOptionalEntryCount: number;
  contentKindStatistics: {
    kind: ContentKind;
    entityGroupCount: number;
    totalQuantity: number;
    roomCount: number;
    required: number;
    encounter: number;
    optional: number;
    affiliated: number;
    private: number;
  }[];
  factionStatistics: {
    factionKey: string;
    monsterGroups: number;
    npcGroups: number;
    monsterQuantity: number;
    npcQuantity: number;
    roomCount: number;
    ownTerritory: number;
    otherTerritory: number;
    contested: number;
    unclaimed: number;
  }[];
  encounterDensity: {
    emptyRoomCount: number;
    encountersPerRoom: number;
    templateCounts: { id: string; count: number }[];
    roomThemeCounts: { id: string | null; count: number }[];
    controlCounts: { status: string; count: number }[];
    headquartersEncounters: number;
    frontierRoomEncounters: number;
  };
}
export interface EncounterEntityPlan {
  schemaVersion: typeof ENCOUNTER_ENTITY_SCHEMA_VERSION;
  encounterGenerationVersion: typeof ENCOUNTER_ENTITY_GENERATION_VERSION;
  inputFingerprint: GenerationContext["recipe"]["inputFingerprint"];
  compositionIdentity: string;
  graphIdentity: string;
  placementIdentity: string;
  corridorIdentity: string;
  factionIdentity: string;
  execution: FactionTerritoryPlan["execution"] & {
    encounterGenerationVersion: string;
    encounterAttemptIndex: number;
  };
  encounters: PlannedEncounter[];
  entities: PlannedEntity[];
  roomSummaries: PlannedRoomContentSummary[];
  encounterDecisions: EncounterRoomDecision[];
  optionalDecisions: OptionalContentDecision[];
  skippedEntries: SkippedEncounterEntry[];
  statistics: EncounterEntityStatistics;
  constraintEvaluation: {
    requiredContents: "verified";
    roles: "verified";
    origins: "verified";
    affiliation: "verified";
    capacity: "groups";
    quantity: "integer-range";
    connectionConditions: "successful-logical-all-types";
    documentApplication: "not-evaluated";
  };
}
export interface EncounterEntityGenerationOptions {
  attemptIndex?: number;
  budget?: GenerationWorkBudget;
  signal?: Pick<AbortSignal, "aborted">;
}
export interface EncounterEntityGenerationMetrics {
  attempts: number;
  requiredEntryEvaluations: number;
  encounterCandidateEvaluations: number;
  applicabilityEvaluations: number;
  roleCandidateEvaluations: number;
  roleBindingAttempts: number;
  contentCandidateEvaluations: number;
  quantityResolutions: number;
  entityGenerationAttempts: number;
  skippedCandidates: number;
  backtrackSteps: number;
  workUnits: number;
  upstreamValidationUnits: number;
  randomWords: number;
  suppressedDiagnostics: number;
}
export interface EncounterIssue {
  code: string;
  message: string;
  context?: Record<string, string | number>;
}
export type EncounterEntityGenerationResult =
  | {
      status: "success";
      plan: EncounterEntityPlan;
      diagnostics: GenerationDiagnostic[];
      metrics: EncounterEntityGenerationMetrics;
    }
  | {
      status: CompositionFailureStatus;
      diagnostics: GenerationDiagnostic[];
      metrics: EncounterEntityGenerationMetrics;
    };
export interface EncounterEntityValidationResult {
  valid: boolean;
  diagnostics: GenerationDiagnostic[];
  metrics: EncounterEntityGenerationMetrics;
}
