import { canonicalSerialize } from '../../canonical';
import { EncounterStop, encounterIssue } from '../runtime';
import type { resolveGenerationEncounter } from '../model';
import type { PlannedEncounter, PlannedEntity, EncounterRoomDecision, OptionalContentDecision } from '../types';

/** A rejecting declaration lets TypeScript carry the already-checked nullable references forward. */
export function invalid(
  message: string,
  code = 'ENCOUNTER_ENTITY_PLAN_INVALID',
): never {
  throw new EncounterStop('invalid-input', encounterIssue(code, message));
}
export const same = (a: unknown, b: unknown) => canonicalSerialize(a) === canonicalSerialize(b);
/** Read views of completed steps. Producers retain the mutable collections they own. */
export interface PlanIndexes {
  readonly encounters: ReadonlyMap<string, PlannedEncounter>;
  readonly entities: ReadonlyMap<string, PlannedEntity>;
  readonly decisions: ReadonlyMap<string, EncounterRoomDecision>;
  readonly optional: ReadonlyMap<string, OptionalContentDecision>;
}
export interface EncounterChecks {
  readonly resolutions: ReadonlyMap<string, ReturnType<typeof resolveGenerationEncounter>>;
  readonly roomCounts: ReadonlyMap<string, number>;
}
export interface EntityChecks {
  readonly originKeys: ReadonlySet<string>;
  readonly entityCounts: ReadonlyMap<string, number>;
  readonly entryKeys: ReadonlyMap<string, string>;
  readonly optionalCounts: ReadonlyMap<string, number>;
}
/** Writer bundles borrowed only by checkEntities while its owned step is in progress. */
export interface EncounterOriginReferences {
  readonly encounters: PlanIndexes['encounters'];
  readonly resolutions: EncounterChecks['resolutions'];
  readonly entryKeys: Map<string, string>;
}
export interface OptionalOriginReferences {
  readonly optional: PlanIndexes['optional'];
  readonly originKeys: Set<string>;
  readonly optionalCounts: Map<string, number>;
}
