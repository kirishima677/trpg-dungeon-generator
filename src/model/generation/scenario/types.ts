import type { GenerationContext } from "../context";
import type { GenerationWorkBudget } from "../workBudget";
import type { GenerationDiagnostic } from "../preflight";
import type { CompositionFailureStatus } from "../composition/types";
import type { EncounterEntityPlan } from "../encounters";
import type { EntityVisibility } from "../../entity";
export const SCENARIO_GENERATION_VERSION = "scenario-generation-v1";
export const SCENARIO_SCHEMA_VERSION = "1.0.0";
export const SCENARIO_LIMITS = {
  diagnostics: 100,
  attempts: 64,
  starts: 3,
  targetsPerTemplate: 8,
  secondaryObjectives: 2,
  maxObjectives: 16,
  maxClues: 64,
  maxEvents: 64,
  maxNodes: 256,
  conditionDepth: 16,
  conditionNodes: 512,
  planBytes: 8 * 1024 * 1024,
  projectionBytes: 16 * 1024 * 1024,
  debugBytes: 2 * 1024 * 1024,
} as const;
export type ScenarioReference =
  | { kind: "room"; roomKey: string }
  | { kind: "faction"; factionKey: string }
  | { kind: "encounter"; encounterKey: string }
  | { kind: "entity"; entityKey: string }
  | { kind: "connection"; edgeKey: string };
export interface ScenarioText {
  templateId: string;
  references: ScenarioReference[];
  text: string;
  visibility: EntityVisibility;
}
export interface NarrativeProposal {
  key: string;
  text: string;
  referencedFacts: ScenarioReference[];
  status: "suggested";
  visibility: "gm-only";
}
export type ScenarioObjectiveKind =
  | "explore-location"
  | "discover-location"
  | "retrieve-content"
  | "contact-character"
  | "investigate-target"
  | "resolve-encounter"
  | "intervene-faction-conflict"
  | "discover-secret";
export type ScenarioCondition =
  | { kind: "always" }
  | { kind: "room-visited"; roomKey: string }
  | { kind: "entity-contacted"; entityKey: string }
  | { kind: "entity-obtained"; entityKey: string }
  | { kind: "encounter-resolved"; encounterKey: string }
  | { kind: "clue-acquired"; clueKey: string }
  | { kind: "objective-completed"; objectiveKey: string }
  | { kind: "event-triggered"; eventKey: string }
  | { kind: "all" | "any"; conditions: ScenarioCondition[] }
  | { kind: "gm-adjudication"; description: string };
export interface ScenarioObjective {
  key: string;
  templateId: string;
  kind: ScenarioObjectiveKind;
  priority: "primary" | "secondary";
  title: ScenarioText;
  description: ScenarioText;
  targets: ScenarioReference[];
  prerequisites: string[];
  successCondition: ScenarioCondition;
  failureCondition: ScenarioCondition;
  assumptions: NarrativeProposal[];
}
export type ScenarioClueSource = ScenarioReference | { kind: "gm-briefing" };
export interface ScenarioClue {
  key: string;
  title: ScenarioText;
  description: ScenarioText;
  source: ScenarioClueSource;
  reveals: ScenarioReference[];
  relatedObjectiveKeys: string[];
  prerequisites: string[];
  acquisitionCondition: ScenarioCondition;
  reliability: "confirmed-fact" | "gm-proposal";
}
export interface ScenarioEvent {
  key: string;
  kind:
    | "enter-location"
    | "encounter-available"
    | "discover-clue"
    | "discover-secret"
    | "contact-character"
    | "obtain-target"
    | "resolve-objective"
    | "gm-triggered";
  title: ScenarioText;
  description: ScenarioText;
  trigger: ScenarioCondition;
  references: ScenarioReference[];
  suggestedOutcome: NarrativeProposal;
}
export interface ScenarioHook {
  key: string;
  title: ScenarioText;
  description: ScenarioText;
  objectiveKeys: string[];
  references: ScenarioReference[];
  assumptions: NarrativeProposal[];
}
export interface ScenarioResolution {
  key: string;
  kind: "success" | "partial-success" | "failure" | "abandoned";
  condition: ScenarioCondition;
  description: ScenarioText;
  suggestedConsequences: NarrativeProposal[];
}
export interface ScenarioProgressionNode {
  key: string;
  kind: "hook" | "clue" | "event" | "objective" | "resolution";
  referenceKey: string;
  condition: ScenarioCondition;
}
export interface ScenarioDependency {
  prerequisiteNodeKey: string;
  dependentNodeKey: string;
  kind: "required" | "optional" | "informational";
}
export interface ScenarioProgressionGraph {
  nodes: ScenarioProgressionNode[];
  dependencies: ScenarioDependency[];
  requiredTopologicalOrder: string[];
  potentiallyAvailableNodeKeys: string[];
  withoutGmNodeKeys: string[];
  maxRequiredDepth: number;
}
export interface ScenarioLocation {
  roomKey: string;
  roles: (
    | "objective-target"
    | "starting-location"
    | "faction-headquarters"
    | "contested-location"
    | "clue-location"
    | "important-encounter"
    | "secret-location"
  )[];
  relatedObjectiveKeys: string[];
  relatedEncounterKeys: string[];
  importanceScore: number;
  description: ScenarioText;
}
export interface ScenarioCharacter {
  entityKey: string;
  roles: ("contact" | "objective-target" | "encounter-participant")[];
  factionKey: string | null;
  roomKey: string;
  quantity: number;
  relatedObjectiveKeys: string[];
  description: ScenarioText;
}
export interface ScenarioFactionContext {
  factionKey: string;
  headquartersRoomKey: string | null;
  controlledRoomKeys: string[];
  contestedRoomKeys: string[];
  relatedCharacterKeys: string[];
  relatedObjectiveKeys: string[];
  existingObjectives: string;
  proposedMotivations: NarrativeProposal[];
}
export interface ScenarioRoomGuide {
  roomKey: string;
  roomThemeId: string | null;
  occupiedCellCount: number;
  control:
    | { status: "unclaimed" }
    | { status: "controlled"; factionKey: string }
    | { status: "contested"; factionKeys: string[] };
  overview: ScenarioText;
  encounterKeys: string[];
  entityKeys: string[];
  objectiveKeys: string[];
  clueKeys: string[];
  eventKeys: string[];
  normalConnectionKeys: string[];
  secretConnectionKeys: string[];
  gmSuggestions: NarrativeProposal[];
}
export interface PlayerBriefingProjection {
  audience: "player";
  title: string;
  background: string;
  hook: string;
  objectives: string[];
  knownInformation?: string[];
  notice: string;
}
export interface GmScenarioProjection {
  audience: "gm";
  title: string;
  sections: { heading: string; paragraphs: string[] }[];
  progression: ScenarioProgressionGraph;
}
export interface ScenarioStatistics {
  objectiveCount: number;
  primaryObjectiveCount: number;
  secondaryObjectiveCount: number;
  keyLocationCount: number;
  keyCharacterCount: number;
  clueCount: number;
  eventCount: number;
  resolutionCount: number;
  dependencyNodeCount: number;
  dependencyEdgeCount: number;
  gmProposalCount: number;
  roomsWithScenarioElements: number;
  maxDependencyDepth: number;
  structurallyReachableObjectives: number;
  gmAdjudicationObjectiveCount: number;
  alternativeClueCount: number;
  requiredClueCount: number;
  relatedEntityCount: number;
}
export interface ScenarioPlan {
  schemaVersion: typeof SCENARIO_SCHEMA_VERSION;
  scenarioGenerationVersion: typeof SCENARIO_GENERATION_VERSION;
  inputFingerprint: GenerationContext["recipe"]["inputFingerprint"];
  compositionIdentity: string;
  graphIdentity: string;
  placementIdentity: string;
  corridorIdentity: string;
  factionIdentity: string;
  encounterEntityIdentity: string;
  execution: EncounterEntityPlan["execution"] & {
    scenarioGenerationVersion: string;
    scenarioAttemptIndex: number;
  };
  selectedTemplateId: string;
  startingLocation: {
    roomKey: string;
    kind: "recommended-room";
    externalEntrance: false;
  };
  title: ScenarioText;
  overview: ScenarioText;
  hooks: ScenarioHook[];
  objectives: ScenarioObjective[];
  keyLocations: ScenarioLocation[];
  keyCharacters: ScenarioCharacter[];
  factionContexts: ScenarioFactionContext[];
  clues: ScenarioClue[];
  events: ScenarioEvent[];
  progression: ScenarioProgressionGraph;
  resolutions: ScenarioResolution[];
  roomGuides: ScenarioRoomGuide[];
  playerBriefing: PlayerBriefingProjection;
  statistics: ScenarioStatistics;
  constraintEvaluation: {
    feasibility: "structurally-feasible" | "requires-gm-adjudication";
    normalReachableRoomKeys: string[];
    conditionScope: "static-possibility-not-session-success";
    resolutionPolicy: "gm-selects-success-first-partial-otherwise-failure-or-abandoned";
    externalEntrance: "not-defined";
    documentApplication: "not-evaluated";
  };
}
export interface ScenarioCompositionOptions {
  attemptIndex?: number;
  budget?: GenerationWorkBudget;
  signal?: Pick<AbortSignal, "aborted">;
}
export interface ScenarioCompositionMetrics {
  attempts: number;
  templateEvaluations: number;
  objectiveTargetEvaluations: number;
  clueCandidateEvaluations: number;
  reachabilityVisitedVertices: number;
  reachabilityVisitedEdges: number;
  dependencyEvaluations: number;
  conditionEvaluations: number;
  backtrackSteps: number;
  workUnits: number;
  upstreamValidationUnits: number;
  randomWords: number;
  suppressedDiagnostics: number;
}
export interface ScenarioIssue {
  code: string;
  message: string;
  context?: Record<string, string | number>;
}
export type ScenarioCompositionResult =
  | {
      status: "success";
      plan: ScenarioPlan;
      diagnostics: GenerationDiagnostic[];
      metrics: ScenarioCompositionMetrics;
    }
  | {
      status: CompositionFailureStatus;
      diagnostics: GenerationDiagnostic[];
      metrics: ScenarioCompositionMetrics;
    };
export interface ScenarioValidationResult {
  valid: boolean;
  diagnostics: GenerationDiagnostic[];
  metrics: ScenarioCompositionMetrics;
}
export interface ScenarioCore {
  startingRoomKey: string;
  selectedTemplateId: string;
  objectives: ScenarioObjective[];
  clues: ScenarioClue[];
  events: ScenarioEvent[];
  hooks: ScenarioHook[];
  resolutions: ScenarioResolution[];
}
