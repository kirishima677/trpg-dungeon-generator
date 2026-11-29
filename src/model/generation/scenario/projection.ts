import { explicitPublicDescription } from "../../entity";
import type { EncounterEntityPlan } from "../encounters";
import type { FactionTerritoryPlan } from "../factions";
import type { GenerationContext } from "../context";
import { canonicalSerialize, deepFreeze } from "../canonical";
import type {
  ScenarioPlan,
  PlayerBriefingProjection,
  GmScenarioProjection,
} from "./types";
import { SCENARIO_LIMITS } from "./types";
/** Authored public template. No private title, target kind, location, count, name, ID or diagnostic is an input. */
export function publicBriefingFromContents(
  contents: EncounterEntityPlan,
): PlayerBriefingProjection {
  const descriptions = [...contents.encounters, ...contents.entities].flatMap(
    (value) => {
      const text = explicitPublicDescription(value);
      return text === undefined ? [] : [text];
    },
  );
  return {
    audience: "player",
    title: "未知の場所への探索",
    background:
      "これから探索へ向かいます。現地で確かめられる情報を集め、行動方針を相談してください。",
    hook: "GMが公開した導入と目的を確認してから、探索を始めてください。",
    objectives: ["公開された探索範囲を調べ、得られた情報を整理する。"],
    ...(descriptions.length ? { knownInformation: descriptions } : {}),
    notice:
      "開始地点・依頼人・報酬・具体的な目的は、GMが公開した情報に従ってください。",
  };
}
export function buildPlayerBriefingProjection(
  plan: ScenarioPlan,
  contents: EncounterEntityPlan,
): PlayerBriefingProjection {
  const safe = publicBriefingFromContents(contents);
  if (canonicalSerialize(plan.playerBriefing) !== canonicalSerialize(safe))
    throw Error(
      "Player Briefingが明示的な公開情報のProjectionと一致しません。",
    );
  return deepFreeze(safe);
}
const sizeCheck = (v: unknown) => {
  if (
    new TextEncoder().encode(canonicalSerialize(v)).length >
    SCENARIO_LIMITS.projectionBytes
  )
    throw Error("Projectionの16 MiB上限です。");
};
export function buildGmScenarioProjection(
  context: GenerationContext,
  plan: ScenarioPlan,
  contents: EncounterEntityPlan,
  factions: FactionTerritoryPlan,
): GmScenarioProjection {
  const sections: GmScenarioProjection["sections"] = [],
    add = (heading: string, paragraphs: string[]) => {
      if (paragraphs.length) sections.push({ heading, paragraphs });
    };
  add("冒険概要", [
    plan.overview.text,
    "推奨開始部屋：" +
      plan.startingLocation.roomKey +
      "（外部入口ではありません）",
  ]);
  add(
    "冒険への導入",
    plan.hooks.flatMap((h) => [
      h.description.text,
      ...h.assumptions.map((p) => "提案：" + p.text),
    ]),
  );
  for (const priority of ["primary", "secondary"])
    add(
      priority === "primary" ? "主要目的" : "副次目的",
      plan.objectives
        .filter((o) => o.priority === priority)
        .flatMap((o) => [
          o.title.text,
          o.description.text,
          "達成条件：" + canonicalSerialize(o.successCondition),
          ...o.assumptions.map((p) => "提案：" + p.text),
        ]),
    );
  add("ダンジョンの概要", [
    `部屋 ${plan.roomGuides.length} / Encounter ${contents.encounters.length} / Entity Group ${contents.entities.length}`,
  ]);
  add(
    "登場する勢力",
    plan.factionContexts.flatMap((f) => {
      const p = factions.factions.find((p) => p.key === f.factionKey)!,
        d = context.catalogs.factions.get(p.factionDefinitionId)!;
      return [
        d.name,
        d.summary,
        d.description,
        d.behavior,
        d.gmNotes,
        "既存の目的：" + (f.existingObjectives || "未設定"),
        "本拠地候補：" + (f.headquartersRoomKey ?? "未設定"),
        "支配：" + f.controlledRoomKeys.join(", "),
        "係争：" + f.contestedRoomKeys.join(", "),
        ...factions.relations
          .filter(
            (r) =>
              r.sourceFactionKey === f.factionKey ||
              r.targetFactionKey === f.factionKey,
          )
          .map(
            (r) =>
              `${r.sourceFactionKey} / ${r.targetFactionKey}: ${r.relation}`,
          ),
        ...f.proposedMotivations.map((p) => "提案：" + p.text),
      ].filter(Boolean);
    }),
  );
  add(
    "重要人物",
    plan.keyCharacters.map((c) => c.description.text),
  );
  add(
    "重要施設",
    plan.keyLocations.map((l) => l.description.text),
  );
  add(
    "手掛かり",
    plan.clues.flatMap((c) => [
      c.key + ": " + c.description.text,
      "情報源：" + canonicalSerialize(c.source) + " / " + c.reliability,
      "取得条件：" + canonicalSerialize(c.acquisitionCondition),
    ]),
  );
  add("冒険の進行", [
    "条件式が正規の情報源です。ORの辺を全て必須と解釈しない。",
    "必須依存の順序：" + plan.progression.requiredTopologicalOrder.join(" → "),
    ...plan.events.map((e) => e.description.text),
  ]);
  add(
    "Encounter一覧",
    contents.encounters.flatMap((e) => {
      const t = context.catalogs.encounters.get(e.encounterTemplateId)!;
      return [
        `${e.key}: ${t.name} / ${e.roomKey}`,
        t.description,
        t.situation,
        t.objectives,
        t.gmNotes,
        "適用条件：" + canonicalSerialize(t.applicability),
        "Role：" +
          e.roleBindings
            .map((b) => {
              const role = t.factionRoles.find((r) => r.id === b.roleId)!,
                f = factions.factions.find((f) => f.key === b.factionKey)!,
                name = context.catalogs.factions.get(
                  f.factionDefinitionId,
                )!.name;
              return `${role.name} → ${name} (${b.factionKey})`;
            })
            .join(", "),
        ...e.entityKeys.map((key) => {
          const entity = contents.entities.find((v) => v.key === key)!,
            c = context.catalogs.contents.get(entity.contentDefinitionId)!;
          return `${entity.customName || c.name} × ${entity.quantity} / ${entity.factionKey ?? "未所属"} / ${c.description} / ${entity.gmNotes} / ${c.gmNotes} / ${canonicalSerialize(c.attributes)}`;
        }),
      ].filter(Boolean);
    }),
  );
  add(
    "部屋ごとの解説",
    plan.roomGuides.flatMap((g) => [
      g.overview.text,
      ...(g.roomThemeId
        ? [
            context.catalogs.roomThemes.get(g.roomThemeId)!.purpose,
            context.catalogs.roomThemes.get(g.roomThemeId)!.description,
            context.catalogs.roomThemes.get(g.roomThemeId)!.gmNotes,
          ].filter(Boolean)
        : []),
      `通常接続：${g.normalConnectionKeys.join(", ")} / 秘密接続：${g.secretConnectionKeys.join(", ")}`,
      `目的：${g.objectiveKeys.join(", ")} / 手掛かり：${g.clueKeys.join(", ")} / Event：${g.eventKeys.join(", ")}`,
      ...g.entityKeys.map((key) => {
        const e = contents.entities.find((v) => v.key === key)!,
          c = context.catalogs.contents.get(e.contentDefinitionId)!;
        return `${e.key}: ${e.customName || c.name} × ${e.quantity} / ${e.origin.kind} / ${e.factionKey ?? "未所属"} / ${c.description} / ${e.gmNotes} / ${c.gmNotes}`;
      }),
    ]),
  );
  add(
    "終了条件",
    plan.resolutions.map(
      (r) =>
        r.kind +
        ": " +
        r.description.text +
        " / " +
        canonicalSerialize(r.condition),
    ),
  );
  add(
    "GM向け補足",
    plan.resolutions.flatMap((r) =>
      r.suggestedConsequences.map((p) => "提案：" + p.text),
    ),
  );
  add("生成上の注意事項", [
    "構造的に可能な進行だけを評価しています。戦闘・交渉・技能判定の成功は保証しません。",
    "終了条件が重なる場合は成功を優先し、それ以外の部分達成・失敗・中止はGMが選択します。",
    canonicalSerialize(plan.constraintEvaluation),
  ]);
  const result: GmScenarioProjection = {
    audience: "gm",
    title: plan.title.text,
    sections,
    progression: structuredClone(plan.progression),
  };
  sizeCheck(result);
  return deepFreeze(result);
}
