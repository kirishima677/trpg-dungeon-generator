import { ENTITY_LIMITS, normalizeEntityEdits } from '../../../entity';
import type { EncounterModel } from '../model';
import type { EncounterEntityPlan } from '../types';
import { EncounterStop, encounterIssue } from '../runtime';
import type { EncounterRun } from '../runtime';
import { invalid } from './state';
import type { PlanIndexes, EncounterChecks, EntityChecks } from './state';
import { checkRequiredOrigin, checkEncounterOrigin, checkOptionalOrigin } from './origins';

export function checkEntities(
  model: EncounterModel,
  p: EncounterEntityPlan,
  run: EncounterRun,
  indexes: PlanIndexes,
  checkedEncounters: EncounterChecks,
  generated: boolean,
): EntityChecks {
  const contentConfig = model.context.settings.contents;
  const originKeys = new Set<string>(),
    entityCounts = new Map<string, number>(),
    entryKeys = new Map<string, string>(),
    optionalCounts = new Map<string, number>();
  const encounterReferences = { encounters: indexes.encounters, resolutions: checkedEncounters.resolutions, entryKeys };
  const optionalReferences = { optional: indexes.optional, originKeys, optionalCounts };
  let snapshotPayloadBytes = 2;
  for (const e of p.entities) {
    run.tick();
    const room = model.byRoom.get(e.roomKey),
      content = model.context.catalogs.contents.get(e.contentDefinitionId);
    if (
      !/^entity-\d{4}$/.test(e.key) ||
      !room ||
      !content ||
      e.kind !== content.kind ||
      !model.entityCompatible.has(content.id)
    )
      invalid("Entityの参照・種別・Snapshotが不正です。");
    normalizeEntityEdits(e);
    if (
      e.factionKey !== null &&
      (!["monster", "npc"].includes(e.kind) ||
        !model.factions.factions.some((f) => f.key === e.factionKey))
    )
      invalid("Entityの所属が不正です。", "ENTITY_AFFILIATION_INVALID");
    entityCounts.set(e.roomKey, (entityCounts.get(e.roomKey) ?? 0) + 1);
    if (entityCounts.get(e.roomKey)! > ENTITY_LIMITS.perRoom)
      invalid("一部屋のEntity Group上限を超えています。");
    // The Plan pins IDs to the Recipe; guard the aggregate payload required for later Snapshot materialization too.
    const bytes = new TextEncoder().encode(
      JSON.stringify({ ...e, contentSnapshot: content }),
    ).length;
    snapshotPayloadBytes += bytes + 1;
    run.tick(1 + Math.ceil(bytes / 1024));
    const o = e.origin;
    // Keep a default for hostile runtime JSON even though the declared union is exhaustive.
    switch (o.kind) {
      case 'room-theme-required': checkRequiredOrigin(e, o, room, originKeys); break;
      case 'encounter-entry': checkEncounterOrigin(model, e, o, encounterReferences, run); break;
      case 'optional-generated': checkOptionalOrigin(contentConfig, e, o, room, optionalReferences); break;
      default: invalid('Entity Originが不正です。', 'ENTITY_ORIGIN_INVALID');
    }

  }
  if (snapshotPayloadBytes > ENTITY_LIMITS.totalBytes) {
    if (generated)
      throw new EncounterStop(
        "budget-exceeded",
        encounterIssue(
          "ENTITY_SNAPSHOT_PAYLOAD_LIMIT",
          "後続Snapshot展開用のEntityデータが8 MiB上限に達しました。",
        ),
      );
    invalid("Entity Snapshot展開用データが8 MiBを超えています。");
  }
  return { originKeys, entityCounts, entryKeys, optionalCounts };
}
