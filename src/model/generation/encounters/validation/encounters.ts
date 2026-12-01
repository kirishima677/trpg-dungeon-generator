import { ENCOUNTER_LIMITS } from '../../../encounter/template';
import { encounterWeight, resolveGenerationEncounter } from '../model';
import type { EncounterModel } from '../model';
import type { EncounterEntityPlan } from '../types';
import type { EncounterRun } from '../runtime';
import { invalid, same } from './state';
import type { PlanIndexes, EncounterChecks } from './state';

export function checkEncounters(
  model: EncounterModel,
  p: EncounterEntityPlan,
  run: EncounterRun,
  indexes: PlanIndexes,
): EncounterChecks {
  const config = model.context.settings.encounters, { decisions } = indexes;
  const resolutions = new Map<
    string,
    ReturnType<typeof resolveGenerationEncounter>
  >(),
    roomCounts = new Map<string, number>(),
    templates = new Set<string>(),
    slots = new Set<string>();
  for (const e of p.encounters) {
    run.tick();
    const room = model.byRoom.get(e.roomKey),
      t = model.context.catalogs.encounters.get(e.encounterTemplateId);
    if (
      !/^encounter-\d{4}$/.test(e.key) ||
      !room ||
      !t ||
      encounterWeight(model, t) <= 0 ||
      !model.context.preflight.candidates.encounters.some(
        (c) => c.definition.id === t.id,
      )
    )
      invalid("Encounterの参照・重み・候補が不正です。");
    const r = resolveGenerationEncounter(
      model,
      room,
      t,
      e.roleBindings,
      run,
    );
    if (r.errors.length || r.conditionWarnings.length)
      invalid(
        "Role・Relation・適用条件を満たしません。",
        "ENCOUNTER_APPLICABILITY_FAILED",
      );
    resolutions.set(e.key, r);
    const origin = { kind: "generated", slotIndex: e.origin.slotIndex },
      decision = decisions.get(e.roomKey),
      slot = JSON.stringify([e.roomKey, e.origin.slotIndex]),
      repeat = JSON.stringify([e.roomKey, e.encounterTemplateId]);
    if (
      !same(e.origin, origin) ||
      !Number.isSafeInteger(e.origin.slotIndex) ||
      e.origin.slotIndex < 0 ||
      !decision?.chanceSelected ||
      e.origin.slotIndex >= decision.requested ||
      slots.has(slot) ||
      (!config.allowRepeatedTemplates && templates.has(repeat))
    )
      invalid("Encounterの枠・重複・生成由来が不正です。");
    slots.add(slot);
    templates.add(repeat);
    roomCounts.set(e.roomKey, (roomCounts.get(e.roomKey) ?? 0) + 1);
    if (roomCounts.get(e.roomKey)! > ENCOUNTER_LIMITS.perRoom)
      invalid("一部屋のEncounter上限を超えています。");
    if (
      e.visibility !== "gm-only" ||
      e.publicDescription !== t.publicDescription ||
      new Set(e.entityKeys).size !== e.entityKeys.length
    )
      invalid("Encounterの公開情報またはEntity参照が不正です。");
  }
  return { resolutions, roomCounts };
}
