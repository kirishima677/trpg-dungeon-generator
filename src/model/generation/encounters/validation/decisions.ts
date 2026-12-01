import { CONTENT_KINDS } from '../../../content';
import type { ContentKind } from '../../../content';
import type { EncounterRoomDecision, OptionalContentDecision } from '../types';
import type { EncounterModel } from '../model';
import type { EncounterRun } from '../runtime';
import { invalid } from './state';
import type { PlanIndexes, EncounterChecks, EntityChecks } from './state';

type EncounterSettings = EncounterModel['context']['settings']['encounters'];
type OptionalSettings = EncounterModel['context']['settings']['contents']['optionalContentsByKind'][ContentKind];

function checkEncounterDraw(
  d: EncounterRoomDecision | undefined,
  roomKey: string,
  roomCounts: ReadonlyMap<string, number>,
  config: EncounterSettings,
): void {
  if (
    !d ||
    typeof d.chanceSelected !== "boolean" ||
    !Number.isSafeInteger(d.requested) ||
    !Number.isSafeInteger(d.generated) ||
    d.generated !== (roomCounts.get(roomKey) ?? 0) ||
    d.generated > d.requested ||
    d.requested < 0 ||
    ![
      "disabled",
      "chance-missed",
      "no-template",
      "generated",
      "unfilled",
      "total-limit",
      "capacity",
    ].includes(d.status)
  )
    invalid("Encounter抽選記録・希望数・実現数が不正です。");
  if (
    !config.enabled
      ? d.chanceSelected || d.requested !== 0 || d.status !== "disabled"
      : d.status === "disabled" ||
      (config.roomEncounterChance === 0 && d.chanceSelected) ||
      (config.roomEncounterChance === 1 && !d.chanceSelected) ||
      (!d.chanceSelected &&
        (d.requested !== 0 || d.status !== "chance-missed")) ||
      (d.chanceSelected &&
        (d.requested < config.encountersPerSelectedRoom.min ||
          d.requested > config.encountersPerSelectedRoom.max))
  )
    invalid("Encounter発生確率・有効設定・希望数に矛盾があります。");
}
function checkOptionalDraw(
  od: OptionalContentDecision | undefined,
  roomKey: string,
  kind: ContentKind,
  optionalCounts: ReadonlyMap<string, number>,
  rule: OptionalSettings,
  enabled: boolean,
): void {
  if (
    !od ||
    typeof od.chanceSelected !== "boolean" ||
    !Number.isSafeInteger(od.requested) ||
    !Number.isSafeInteger(od.generated) ||
    od.generated !==
    (optionalCounts.get(JSON.stringify([roomKey, kind])) ?? 0) ||
    od.generated > od.requested ||
    od.requested < 0 ||
    ![
      "disabled",
      "chance-missed",
      "no-candidate",
      "generated",
      "capacity",
      "candidate-shortage",
    ].includes(od.status)
  )
    invalid("Optional抽選記録が不正です。");
  if (
    !enabled
      ? od.chanceSelected ||
      od.requested !== 0 ||
      od.status !== "disabled"
      : od.status === "disabled" ||
      (rule.chancePerRoom === 0 && od.chanceSelected) ||
      (rule.chancePerRoom === 1 && !od.chanceSelected) ||
      (!od.chanceSelected &&
        (od.requested !== 0 || od.status !== "chance-missed")) ||
      (od.chanceSelected &&
        (od.requested < rule.groupsPerSelectedRoom.min ||
          od.requested > rule.groupsPerSelectedRoom.max))
  )
    invalid("Optionalの発生確率・設定・希望数に矛盾があります。");
}

export function checkRoomDecisions(
  model: EncounterModel,
  run: EncounterRun,
  indexes: PlanIndexes,
  encounterChecks: EncounterChecks,
  entityChecks: EntityChecks,
): void {
  const config = model.context.settings.encounters, contentConfig = model.context.settings.contents;
  const { decisions, optional } = indexes, { roomCounts } = encounterChecks, { originKeys, optionalCounts } = entityChecks;
  for (const room of model.rooms) {
    run.tick();
    for (const entry of room.required) {
      run.tick();
      if (
        !originKeys.has(
          JSON.stringify([
            "required",
            room.roomKey,
            room.roomThemeId,
            entry.id,
          ]),
        )
      )
        invalid(
          "必須Room Contentが欠落しています。",
          "ENTITY_REQUIRED_CONTENT_MISSING",
        );
    }
    checkEncounterDraw(decisions.get(room.roomKey), room.roomKey, roomCounts, config);
    for (const kind of CONTENT_KINDS) {
      run.tick();
      const od = optional.get(JSON.stringify([room.roomKey, kind])),
        rule = contentConfig.optionalContentsByKind[kind],
        enabled = contentConfig.generateOptionalContents && rule.enabled;
      checkOptionalDraw(od, room.roomKey, kind, optionalCounts, rule, enabled);
    }
  }
}
