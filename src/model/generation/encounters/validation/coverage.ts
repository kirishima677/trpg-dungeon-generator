import { ENTITY_LIMITS } from '../../../entity';
import { weightedEntryCandidates } from '../model';
import type { EncounterModel } from '../model';
import type { EncounterEntityPlan } from '../types';
import type { EncounterRun } from '../runtime';
import { invalid } from './state';
import type { PlanIndexes, EncounterChecks, EntityChecks } from './state';

export function checkEntryCoverage(
  model: EncounterModel,
  p: EncounterEntityPlan,
  run: EncounterRun,
  indexes: PlanIndexes,
  encounterChecks: EncounterChecks,
  entityChecks: EntityChecks,
): void {
  const { encounters, entities } = indexes, { resolutions } = encounterChecks, { entryKeys, entityCounts } = entityChecks;
  const skipped = new Map<string, (typeof p.skippedEntries)[number]>();
  for (const s of p.skippedEntries) {
    run.tick();
    const key = JSON.stringify([s.encounterKey, s.entryId]),
      e = encounters.get(s.encounterKey),
      row = resolutions
        .get(s.encounterKey)
        ?.entries.find((r) => r.entry.id === s.entryId);
    if (
      skipped.has(key) ||
      !e ||
      !row ||
      row.entry.required ||
      entryKeys.has(key) ||
      !["unbound-role", "no-candidate", "capacity"].includes(s.reason)
    )
      invalid("任意Entryのスキップ記録が不正です。");
    const unbound =
      !!row.entry.factionRoleId &&
      !e.roleBindings.some((b) => b.roleId === row.entry.factionRoleId);
    if (
      s.reason === "unbound-role"
        ? !unbound
        : s.reason === "no-candidate"
          ? unbound ||
          weightedEntryCandidates(model, row.entry, row.candidates, run)
            .length > 0
          : unbound ||
          !(
            p.entities.length >=
            Math.min(
              ENTITY_LIMITS.total,
              model.context.settings.limits.maxTotalEntities,
            ) ||
            (entityCounts.get(e.roomKey) ?? 0) >= ENTITY_LIMITS.perRoom
          )
    )
      invalid("任意Entryのスキップ理由が不正です。");
    skipped.set(key, s);
  }
  for (const e of p.encounters) {
    run.tick(e.entityKeys.length);
    for (const key of e.entityKeys) {
      const entity = entities.get(key);
      if (
        !entity ||
        entity.origin.kind !== "encounter-entry" ||
        entity.origin.encounterKey !== e.key
      )
        invalid("Encounterが孤立・別Encounter由来Entityを参照しています。");
    }
    for (const row of resolutions.get(e.key)!.entries) {
      run.tick();
      const key = JSON.stringify([e.key, row.entry.id]);
      if (
        row.entry.required
          ? !entryKeys.has(key)
          : !entryKeys.has(key) && !skipped.has(key)
      )
        invalid(
          "Encounter Entryが欠落しています。",
          "ENCOUNTER_REQUIRED_ENTRY_UNRESOLVED",
        );
    }
  }
}
