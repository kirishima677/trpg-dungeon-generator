import type { ScenarioModel } from "./model";
import { referenceName } from "./model";
import type { ObjectiveTargetCandidate } from "./templates";
import type {
  ScenarioText,
  NarrativeProposal,
  ScenarioObjective,
  ScenarioCondition,
  ScenarioClue,
  ScenarioClueSource,
  ScenarioCore,
  ScenarioEvent,
  ScenarioHook,
  ScenarioResolution,
  ScenarioReference,
} from "./types";
export const gmText = (
  templateId: string,
  references: readonly ScenarioReference[],
  text: string,
): ScenarioText => ({
  templateId,
  references: structuredClone([...references]),
  text,
  visibility: "gm-only",
});
export const proposal = (
  key: string,
  text: string,
  refs: readonly ScenarioReference[],
): NarrativeProposal => ({
  key,
  text,
  referencedFacts: structuredClone([...refs]),
  status: "suggested",
  visibility: "gm-only",
});
const verbs: Record<ScenarioObjective["kind"], string> = {
  "explore-location": "施設を探索する",
  "discover-location": "指定施設を確認する",
  "retrieve-content": "指定物品を取得する",
  "contact-character": "既存NPCのGroupと接触する",
  "investigate-target": "既存の対象を調査する",
  "resolve-encounter": "既存Encounterの解決を図る",
  "intervene-faction-conflict": "既存の対立状況へ関与する",
  "discover-secret": "秘密接続の発見方法を検討する",
};
export function targetAction(
  kind: ScenarioObjective["kind"],
  refs: readonly ScenarioReference[],
): ScenarioCondition {
  const entity = refs.find(
      (r): r is Extract<ScenarioReference, { kind: "entity" }> =>
        r.kind === "entity",
    ),
    encounter = refs.find(
      (r): r is Extract<ScenarioReference, { kind: "encounter" }> =>
        r.kind === "encounter",
    ),
    room = refs.find(
      (r): r is Extract<ScenarioReference, { kind: "room" }> =>
        r.kind === "room",
    );
  if (kind === "retrieve-content" && entity)
    return { kind: "entity-obtained", entityKey: entity.entityKey };
  if (kind === "contact-character" && entity)
    return { kind: "entity-contacted", entityKey: entity.entityKey };
  if (kind === "resolve-encounter" && encounter)
    return { kind: "encounter-resolved", encounterKey: encounter.encounterKey };
  if (room) return { kind: "room-visited", roomKey: room.roomKey };
  throw Error("目的対象の行為を構成できません。");
}
export const requiresAdjudication = (kind: ScenarioObjective["kind"]) =>
  [
    "retrieve-content",
    "investigate-target",
    "resolve-encounter",
    "intervene-faction-conflict",
    "discover-secret",
  ].includes(kind);
export function objectiveNarrative(
  m: ScenarioModel,
  kind: ScenarioObjective["kind"],
  refs: ScenarioReference[],
  key: string,
) {
  const names = refs.map((r) => referenceName(m, r)).join(" / "),
    assumptions = requiresAdjudication(kind)
      ? [
          proposal(
            `${key}-assumption`,
            "達成方法・取得可能性・情報提示・判定はGMが設定する。戦闘や交渉の成功を保証しない。",
            refs,
          ),
        ]
      : [];
  return {
    title: gmText(`objective-title:${kind}`, refs, `${verbs[kind]}：${names}`),
    description: gmText(
      `objective-description:${kind}`,
      refs,
      `${names}を対象とする。実在する配置と所在だけを前提に、${verbs[kind]}。${kind === "contact-character" ? "数量付きGroupを一名の固有人物へ分割しない。" : ""}${requiresAdjudication(kind) ? "具体的な成立条件はGMの判断を要する。" : "通常物理ネットワーク上の到達可能性を確認する。"}`,
    ),
    assumptions,
  };
}
export function makeObjective(
  m: ScenarioModel,
  c: ObjectiveTargetCandidate,
  priority: ScenarioObjective["priority"],
  key: string,
): ScenarioObjective {
  const action = targetAction(c.kind, c.targets),
    conditions: ScenarioCondition[] = [action];
  if (requiresAdjudication(c.kind))
    conditions.push({
      kind: "gm-adjudication",
      description: "具体的な達成方法と結果をGMが判定する。",
    });
  return {
    key,
    templateId: c.templateId,
    kind: c.kind,
    priority,
    ...objectiveNarrative(m, c.kind, c.targets, key),
    targets: structuredClone(c.targets),
    prerequisites: [],
    successCondition:
      conditions.length === 1 ? conditions[0] : { kind: "all", conditions },
    failureCondition: {
      kind: "gm-adjudication",
      description:
        "対象の喪失や冒険の中止等を踏まえ、目的達成不能かGMが判断する。",
    },
  };
}
export function clueNarrative(
  m: ScenarioModel,
  c: Pick<ScenarioClue, "key" | "source" | "reveals" | "reliability">,
) {
  const refs =
      c.source.kind === "gm-briefing"
        ? [...c.reveals]
        : [c.source, ...c.reveals],
    names = c.reveals.map((r) => referenceName(m, r)).join(" / ");
  return {
    title: gmText("clue-title", refs, `対象の手掛かり：${names}`),
    description: gmText(
      `clue:${c.reliability}`,
      refs,
      c.reliability === "gm-proposal"
        ? `情報提供案：${names}へ関心を向ける情報をGMが提示する。情報源の知識・物理的な手紙・事件の存在は確定しない。`
        : `配置から確認できる情報：${names}。`,
    ),
  };
}
export function sourceCondition(
  m: ScenarioModel,
  source: ScenarioClueSource,
): ScenarioCondition {
  switch (source.kind) {
    case "gm-briefing":
      return { kind: "always" };
    case "room":
      return { kind: "room-visited", roomKey: source.roomKey };
    case "entity":
      return { kind: "entity-contacted", entityKey: source.entityKey };
    case "encounter":
      return { kind: "encounter-resolved", encounterKey: source.encounterKey };
    case "faction": {
      const f = m.facts.factionsByKey.get(source.factionKey)!;
      return {
        kind: "room-visited",
        roomKey: f.headquartersRoomKey ?? f.territorySeedRoomKeys[0],
      };
    }
    case "connection": {
      const e = m.facts.connectionsByKey.get(source.edgeKey)!;
      return { kind: "room-visited", roomKey: e.sourceRoomKey };
    }
  }
}
export function makeClue(
  m: ScenarioModel,
  objective: ScenarioObjective,
  source: ScenarioClueSource,
  key: string,
): ScenarioClue {
  const value = {
    key,
    source: structuredClone(source),
    reveals: structuredClone(objective.targets),
    reliability: "gm-proposal" as const,
  };
  return {
    ...value,
    ...clueNarrative(m, value),
    relatedObjectiveKeys: [objective.key],
    prerequisites: [],
    acquisitionCondition: sourceCondition(m, source),
  };
}
export function makeHook(primary: ScenarioObjective): ScenarioHook {
  return {
    key: "hook-0001",
    title: gmText("hook-title", primary.targets, "冒険への導入案"),
    description: gmText(
      "hook-description",
      primary.targets,
      `探索の関心を「${primary.title.text}」へ向ける。依頼人や報酬の存在を確定しない。`,
    ),
    objectiveKeys: [primary.key],
    references: structuredClone(primary.targets),
    assumptions: [
      proposal(
        "hook-0001-assumption",
        "依頼人・報酬・ダンジョン外からの導入はGMが設定する。新しいNPCや外部接続は生成しない。",
        [],
      ),
    ],
  };
}
export function makeEvent(
  m: ScenarioModel,
  o: ScenarioObjective,
  index: number,
): ScenarioEvent {
  const room = o.targets.find(
      (r): r is Extract<ScenarioReference, { kind: "room" }> =>
        r.kind === "room",
    )!,
    key = `event-${String(index + 1).padStart(4, "0")}`;
  return {
    key,
    kind: "enter-location",
    title: gmText("event-title", [room], `${referenceName(m, room)}の訪問候補`),
    description: gmText(
      "event-description",
      [room],
      `${referenceName(m, room)}を訪問した際に関連目的の状況を確認する。自動的なゲーム状態変更は行わない。`,
    ),
    trigger: { kind: "room-visited", roomKey: room.roomKey },
    references: [structuredClone(room)],
    suggestedOutcome: proposal(
      `${key}-outcome`,
      "目的への進展を示す場面をGMが採用できる。",
      o.targets,
    ),
  };
}
export function makeResolutions(
  objectives: ScenarioObjective[],
): ScenarioResolution[] {
  const primary = objectives.filter((o) => o.priority === "primary"),
    secondary = objectives.filter((o) => o.priority === "secondary"),
    refs = primary.flatMap((o) => o.targets),
    success: ScenarioCondition =
      primary.length === 1
        ? { kind: "objective-completed", objectiveKey: primary[0].key }
        : {
            kind: "all",
            conditions: primary.map((o) => ({
              kind: "objective-completed",
              objectiveKey: o.key,
            })),
          };
  return (["success", "partial-success", "failure", "abandoned"] as const).map(
    (kind, i) => ({
      key: `resolution-${String(i + 1).padStart(4, "0")}`,
      kind,
      condition:
        kind === "success"
          ? success
          : kind === "partial-success" && secondary.length
            ? {
                kind: "all" as const,
                conditions: [
                  {
                    kind: "any" as const,
                    conditions: secondary.map((o) => ({
                      kind: "objective-completed" as const,
                      objectiveKey: o.key,
                    })),
                  },
                  {
                    kind: "gm-adjudication" as const,
                    description:
                      "成功条件未達の場合に部分的な進展としてGMが認める。",
                  },
                ],
              }
            : {
                kind: "gm-adjudication" as const,
                description:
                  kind === "abandoned"
                    ? "冒険中止をGMが確認する。"
                    : kind === "failure"
                      ? "主要目的が達成不能とGMが判断する。"
                      : "成功条件未達の場合に部分的な進展をGMが認める。",
              },
      description: gmText(
        `resolution:${kind}`,
        refs,
        kind === "success"
          ? "主要目的の達成。副次目的の未達は主要目的の成功を否定しない。"
          : kind === "partial-success"
            ? "主要目的の成功に該当しない場合、部分的な進展をGMが評価する。"
            : kind === "failure"
              ? "GMが主要目的の達成不能を確認した場合の終了。"
              : "参加者が冒険を中止した場合の終了。",
      ),
      suggestedConsequences: [
        proposal(
          `resolution-${String(i + 1).padStart(4, "0")}-consequence`,
          "終了後の関係・支配・人物への影響はGMが提案として決める。上流Planへ反映しない。",
          refs,
        ),
      ],
    }),
  );
}
export function coreFromObjectives(
  m: ScenarioModel,
  startingRoomKey: string,
  objectives: ScenarioObjective[],
  clues: ScenarioClue[],
): ScenarioCore {
  return {
    startingRoomKey,
    selectedTemplateId: objectives[0].templateId,
    objectives,
    clues,
    events: objectives.map((o, i) => makeEvent(m, o, i)),
    hooks: [makeHook(objectives[0])],
    resolutions: makeResolutions(objectives),
  };
}
