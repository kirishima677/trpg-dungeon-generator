import { normalizeEntityEdits } from '../../../entity';
import { weightedEntryCandidates } from '../model';
import type { EncounterModel, GenerationRoomContext } from '../model';
import type { PlannedEntity, PlannedEntityOrigin } from '../types';
import type { EncounterRun } from '../runtime';
import { invalid, same } from './state';
import type { EncounterOriginReferences, OptionalOriginReferences } from './state';

export function checkRequiredOrigin(
  e: PlannedEntity,
  o: Extract<PlannedEntityOrigin, { kind: 'room-theme-required' }>,
  room: GenerationRoomContext,
  originKeys: Set<string>,
): void {

  const entry = room.required.find((r) => r.id === o.requiredEntryId),
    expected = {
      kind: o.kind,
      roomThemeId: room.roomThemeId,
      requiredEntryId: o.requiredEntryId,
    },
    key = JSON.stringify([
      "required",
      e.roomKey,
      o.roomThemeId,
      o.requiredEntryId,
    ]);
  if (
    !same(o, expected) ||
    !entry ||
    entry.contentId !== e.contentDefinitionId ||
    entry.expectedKind !== e.kind ||
    e.factionKey !== null ||
    !same(normalizeEntityEdits(e), normalizeEntityEdits(entry)) ||
    originKeys.has(key)
  )
    invalid(
      "必須Entryの内容・数量・由来・一意性が不正です。",
      "ENTITY_ORIGIN_INVALID",
    );
  originKeys.add(key);
}
export function checkEncounterOrigin(
  model: EncounterModel,
  e: PlannedEntity,
  o: Extract<PlannedEntityOrigin, { kind: 'encounter-entry' }>,
  references: EncounterOriginReferences,
  run: EncounterRun,
): void {
  const { encounters, resolutions, entryKeys } = references;

  const encounter = encounters.get(o.encounterKey),
    r = resolutions.get(o.encounterKey),
    row = r?.entries.find((row) => row.entry.id === o.encounterEntryId),
    entry = row?.entry,
    role = entry?.factionRoleId
      ? encounter?.roleBindings.find(
        (b) => b.roleId === entry.factionRoleId,
      )
      : undefined,
    key = JSON.stringify([o.encounterKey, o.encounterEntryId]);
  if (
    !encounter ||
    encounter.roomKey !== e.roomKey ||
    !entry ||
    entryKeys.has(key) ||
    !encounter.entityKeys.includes(e.key)
  )
    invalid(
      "Encounter Entityの相互参照・部屋・Entryが不正です。",
      "ENTITY_ORIGIN_INVALID",
    );
  const expected = {
    kind: o.kind,
    encounterKey: o.encounterKey,
    encounterEntryId: o.encounterEntryId,
    ...(entry.factionRoleId ? { roleId: entry.factionRoleId } : {}),
  };
  if (
    !same(o, expected) ||
    e.factionKey !== (role?.factionKey ?? null) ||
    (entry.factionRoleId && !role) ||
    e.quantity < entry.quantity.min ||
    e.quantity > entry.quantity.max ||
    !weightedEntryCandidates(model, entry, row.candidates, run).some(
      (c) => c.value.id === e.contentDefinitionId,
    ) ||
    !same(
      normalizeEntityEdits(e),
      normalizeEntityEdits({ ...entry, quantity: e.quantity }),
    )
  )
    invalid("Encounter Entryの候補・数量・所属・編集情報が不正です。");
  entryKeys.set(key, e.key);
}
export function checkOptionalOrigin(
  contentConfig: EncounterModel['context']['settings']['contents'],
  e: PlannedEntity,
  o: Extract<PlannedEntityOrigin, { kind: 'optional-generated' }>,
  room: GenerationRoomContext,
  references: OptionalOriginReferences,
): void {
  const { optional, originKeys, optionalCounts } = references;

  const rule = contentConfig.optionalContentsByKind[e.kind],
    d = optional.get(JSON.stringify([e.roomKey, e.kind])),
    key = JSON.stringify([
      "optional-slot",
      e.roomKey,
      e.kind,
      o.slotIndex,
    ]),
    definitionKey = JSON.stringify([
      e.roomKey,
      e.kind,
      e.contentDefinitionId,
    ]);
  if (
    !contentConfig.generateOptionalContents ||
    !rule.enabled ||
    !d?.chanceSelected ||
    !Number.isSafeInteger(o.slotIndex) ||
    o.slotIndex < 0 ||
    o.slotIndex >= d.requested ||
    o.generationRuleKey !== e.kind ||
    originKeys.has(key) ||
    (!rule.allowRepeatedDefinitions && originKeys.has(definitionKey)) ||
    !room.optional[e.kind].some(
      (c) => c.definition.id === e.contentDefinitionId && c.weight > 0,
    ) ||
    e.quantity < rule.quantityPerGroup.min ||
    e.quantity > rule.quantityPerGroup.max ||
    e.factionKey !== null ||
    e.customName !== "" ||
    e.publicDescription !== "" ||
    e.gmNotes !== "" ||
    e.visibility !== "gm-only" ||
    !same(o, {
      kind: o.kind,
      generationRuleKey: e.kind,
      slotIndex: o.slotIndex,
    })
  )
    invalid(
      "独立Optional Contentの設定・候補・数量・重複・所属が不正です。",
    );
  originKeys.add(key);
  originKeys.add(definitionKey);
  const group = JSON.stringify([e.roomKey, e.kind]);
  optionalCounts.set(group, (optionalCounts.get(group) ?? 0) + 1);
}
