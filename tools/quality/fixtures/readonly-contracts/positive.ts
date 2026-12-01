import type { EditingSnapshot } from '../../../../src/application/persistence/editingSession';
import type { PlanIndexes, EncounterChecks, EntityChecks, EncounterOriginReferences, OptionalOriginReferences } from '../../../../src/model/generation/encounters/validation/state';

export function read(indexes: PlanIndexes, encounters: EncounterChecks, entities: EntityChecks, snapshot: EditingSnapshot<string>) {
  return [indexes.encounters.get('encounter'), encounters.roomCounts.get('room'), entities.originKeys.has('origin'), snapshot.status];
}
export function writeOwnedOrigins(encounter: EncounterOriginReferences, optional: OptionalOriginReferences) {
  encounter.entryKeys.set('entry', 'entity');
  optional.originKeys.add('origin');
  optional.optionalCounts.set('room-kind', 1);
}
