import type { EditingSnapshot } from '../../../../src/application/persistence/editingSession';
import type { PlanIndexes, EncounterChecks, EntityChecks } from '../../../../src/model/generation/encounters/validation/state';

export function forbidden(indexes: PlanIndexes, encounters: EncounterChecks, entities: EntityChecks, snapshot: EditingSnapshot<string>) {
  indexes.encounters.clear();
  encounters.resolutions.clear();
  entities.originKeys.add('origin');
  indexes.encounters = new Map();
  snapshot.status = 'clean';
  snapshot.revision = 'r2';
}
