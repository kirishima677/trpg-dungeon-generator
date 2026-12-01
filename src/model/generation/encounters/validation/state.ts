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
export interface PlanIndexes {
  encounters: Map<string, PlannedEncounter>;
  entities: Map<string, PlannedEntity>;
  decisions: Map<string, EncounterRoomDecision>;
  optional: Map<string, OptionalContentDecision>;
}
export interface EncounterChecks {
  resolutions: Map<string, ReturnType<typeof resolveGenerationEncounter>>;
  roomCounts: Map<string, number>;
}
export interface EntityChecks {
  originKeys: Set<string>;
  entityCounts: Map<string, number>;
  entryKeys: Map<string, string>;
  optionalCounts: Map<string, number>;
}
export interface EncounterOriginReferences {
  encounters: PlanIndexes['encounters'];
  resolutions: EncounterChecks['resolutions'];
  entryKeys: EntityChecks['entryKeys'];
}
export interface OptionalOriginReferences {
  optional: PlanIndexes['optional'];
  originKeys: EntityChecks['originKeys'];
  optionalCounts: EntityChecks['optionalCounts'];
}
