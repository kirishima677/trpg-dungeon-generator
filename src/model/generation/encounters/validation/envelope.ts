import { ENTITY_LIMITS } from '../../../entity';
import { CONTENT_KINDS } from '../../../content';
import { ENCOUNTER_LIMITS } from '../../../encounter/template';
import type { EncounterModel } from '../model';
import type { EncounterEntityPlan } from '../types';
import { invalid } from './state';
import type { PlanIndexes } from './state';

export function checkPlanEnvelope(
  model: EncounterModel,
  p: EncounterEntityPlan,
): PlanIndexes {
  const config = model.context.settings.encounters;
  if (p.factionIdentity !== model.factionIdentity)
    invalid(
      "Faction Planの識別情報が一致しません。",
      "ENCOUNTER_FACTION_IDENTITY_MISMATCH",
    );
  if (
    !Number.isSafeInteger(p.execution.encounterAttemptIndex) ||
    p.execution.encounterAttemptIndex < 0
  )
    invalid("試行番号が不正です。");
  if (
    p.encounters.length >
    Math.min(
      ENCOUNTER_LIMITS.total,
      config.maxTotalEncounters ?? ENCOUNTER_LIMITS.total,
    ) ||
    (!config.enabled && p.encounters.length)
  )
    invalid("Encounter全体上限・有効設定が不正です。");
  if (
    p.entities.length >
    Math.min(
      ENTITY_LIMITS.total,
      model.context.settings.limits.maxTotalEntities,
    )
  )
    invalid("Entity Group全体上限を超えています。");
  const encounters = new Map(p.encounters.map((e) => [e.key, e])),
    entities = new Map(p.entities.map((e) => [e.key, e]));
  if (
    encounters.size !== p.encounters.length ||
    entities.size !== p.entities.length
  )
    invalid("Encounter/Entity Keyが重複しています。");
  const decisions = new Map(p.encounterDecisions.map((d) => [d.roomKey, d])),
    optional = new Map(
      p.optionalDecisions.map((d) => [
        JSON.stringify([d.roomKey, d.kind]),
        d,
      ]),
    );
  if (
    decisions.size !== model.rooms.length ||
    decisions.size !== p.encounterDecisions.length ||
    optional.size !== model.rooms.length * CONTENT_KINDS.length ||
    optional.size !== p.optionalDecisions.length
  )
    invalid("部屋ごとの抽選記録が不足・重複しています。");
  return { encounters, entities, decisions, optional };
}
