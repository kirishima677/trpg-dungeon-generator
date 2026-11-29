import type { GenerationContext } from "../context";
import { isGenerationContext } from "../context";
import { canonicalSerialize, compareIds } from "../canonical";
import {
  prepareScenarioModel,
  referenceExists,
  referenceRooms,
  referenceKey,
  normalDistances,
  referenceName,
} from "./model";
import type { ScenarioModel } from "./model";
import { ScenarioRun, ScenarioStop, scenarioIssue } from "./runtime";
import {
  resolveObjectiveCandidates,
  SCENARIO_TEMPLATES,
  candidateKey,
} from "./templates";
import {
  objectiveNarrative,
  clueNarrative,
  targetAction,
  requiresAdjudication,
  makeHook,
  makeResolutions,
  gmText,
  sourceCondition,
} from "./narrative";
import { conditionRequires, validateScenarioCondition } from "./conditions";
import { finalizeScenarioPlan } from "./plan";
import { SCENARIO_LIMITS } from "./types";
import type {
  ScenarioPlan,
  ScenarioCore,
  ScenarioReference,
  ScenarioText,
  NarrativeProposal,
  ScenarioIssue,
  ScenarioValidationResult,
  ScenarioCondition,
} from "./types";
const equal = (a: unknown, b: unknown) =>
  canonicalSerialize(a) === canonicalSerialize(b);
export function normalizeScenarioOrder(value: unknown): ScenarioPlan {
  const p = JSON.parse(canonicalSerialize(value)) as ScenarioPlan;
  for (const list of [p.objectives, p.clues, p.events, p.hooks, p.resolutions])
    list.sort((a, b) => compareIds(a.key, b.key));
  return p;
}
export function validateScenarioUsingModel(
  m: ScenarioModel,
  value: unknown,
  run: ScenarioRun,
  generated = false,
): ScenarioIssue | undefined {
  const invalid = (message: string, code = "SCENARIO_PLAN_INVALID"): never => {
    throw new ScenarioStop("invalid-input", scenarioIssue(code, message));
  };
  try {
    const text = canonicalSerialize(value);
    run.tick(1 + Math.ceil(text.length / 1024));
    if (new TextEncoder().encode(text).length > SCENARIO_LIMITS.planBytes) {
      if (generated)
        throw new ScenarioStop(
          "budget-exceeded",
          scenarioIssue(
            "SCENARIO_PLAN_SIZE_LIMIT",
            "シナリオPlanの8 MiB上限に達しました。",
          ),
        );
      return scenarioIssue(
        "SCENARIO_PLAN_INVALID",
        "シナリオPlanは8 MiBまでです。",
      );
    }
    const p = normalizeScenarioOrder(value);
    const exact = (v: object, fields: string[]) => {
      run.tick(fields.length);
      if (!equal(Object.keys(v).sort(compareIds), fields.sort(compareIds)))
        invalid("オブジェクトに未知・不足の属性があります。");
    };
    if (p.encounterEntityIdentity !== m.encounterEntityIdentity)
      invalid(
        "Encounter Entity Planの識別情報が一致しません。",
        "SCENARIO_PLAN_IDENTITY_MISMATCH",
      );
    if (
      !Number.isSafeInteger(p.execution.scenarioAttemptIndex) ||
      p.execution.scenarioAttemptIndex < 0 ||
      p.startingLocation.kind !== "recommended-room" ||
      p.startingLocation.externalEntrance !== false ||
      !m.facts.roomsByKey.has(p.startingLocation.roomKey)
    )
      invalid("試行番号・開始地点候補が不正です。");
    exact(p.startingLocation, ["roomKey", "kind", "externalEntrance"]);
    if (
      !p.objectives.length ||
      p.objectives.length > SCENARIO_LIMITS.maxObjectives ||
      p.objectives.filter((o) => o.priority === "primary").length !== 1 ||
      p.objectives[0].priority !== "primary" ||
      p.clues.length > SCENARIO_LIMITS.maxClues ||
      p.events.length > SCENARIO_LIMITS.maxEvents ||
      p.hooks.length !== 1 ||
      p.resolutions.length !== 4
    )
      invalid("必須シナリオ構造または上限が不正です。");
    const nodeKinds = new Map<string, string>(),
      add = (key: string, kind: string) => {
        if (
          typeof key !== "string" ||
          !new RegExp(`^${kind}-[0-9]{4}$`).test(key) ||
          nodeKinds.has(key)
        )
          invalid("シナリオKeyの種別・一意性が不正です。");
        nodeKinds.set(key, kind);
      };
    for (const o of p.objectives) add(o.key, "objective");
    for (const c of p.clues) add(c.key, "clue");
    for (const e of p.events) add(e.key, "event");
    for (const h of p.hooks) add(h.key, "hook");
    for (const r of p.resolutions) add(r.key, "resolution");
    const checkRef = (r: ScenarioReference) => {
      run.tick();
      if (!r || typeof r !== "object" || !referenceExists(m, r))
        invalid(
          "上流Planに存在しない参照です。",
          "SCENARIO_TARGET_REFERENCE_INVALID",
        );
      const key =
        r.kind === "room"
          ? "roomKey"
          : r.kind === "entity"
            ? "entityKey"
            : r.kind === "faction"
              ? "factionKey"
              : r.kind === "encounter"
                ? "encounterKey"
                : "edgeKey";
      exact(r, ["kind", key]);
    };
    const checkText = (t: ScenarioText) => {
      exact(t, ["templateId", "references", "text", "visibility"]);
      if (
        typeof t.text !== "string" ||
        t.text.length > 100000 ||
        typeof t.templateId !== "string" ||
        t.visibility !== "gm-only"
      )
        invalid(
          "Scenario Textは検証済みGM専用テンプレートが必要です。",
          "SCENARIO_VISIBILITY_CONFLICT",
        );
      for (const r of t.references) checkRef(r);
    };
    const checkProposal = (p: NarrativeProposal) => {
      exact(p, ["key", "text", "referencedFacts", "status", "visibility"]);
      if (
        typeof p.key !== "string" ||
        typeof p.text !== "string" ||
        p.text.length > 20000 ||
        p.status !== "suggested" ||
        p.visibility !== "gm-only"
      )
        invalid("提案を確定事実・公開情報として扱うことはできません。");
      for (const r of p.referencedFacts) checkRef(r);
    };
    const reachable = new Set(
        normalDistances(m, p.startingLocation.roomKey, run).keys(),
      ),
      uniqueObjectives = new Set<string>(),
      byKey = new Map(p.objectives.map((o) => [o.key, o]));
    for (const o of p.objectives) {
      run.tick();
      exact(o, [
        "key",
        "templateId",
        "kind",
        "priority",
        "title",
        "description",
        "targets",
        "prerequisites",
        "successCondition",
        "failureCondition",
        "assumptions",
      ]);
      if (!["primary", "secondary"].includes(o.priority))
        invalid("Objectiveの優先度が不正です。");
      const t = SCENARIO_TEMPLATES.find(
        (t) => t.id === o.templateId && t.weight > 0 && t.kind === o.kind,
      );
      if (!t) invalid("未対応・重み0・種別不一致のTemplateです。");
      for (const r of o.targets) checkRef(r);
      const signature = candidateKey(o),
        candidates = resolveObjectiveCandidates(m, t!, run);
      if (
        !candidates.some((c) => candidateKey(c) === signature) ||
        uniqueObjectives.has(signature)
      )
        invalid("目的対象の種別・所在・関連・一意性が不正です。");
      uniqueObjectives.add(signature);
      for (const r of o.targets)
        for (const room of referenceRooms(m, r, run))
          if (!reachable.has(room))
            invalid(
              "目的対象へ通常物理ネットワークで到達できません。",
              "SCENARIO_TARGET_UNREACHABLE",
            );
      checkText(o.title);
      checkText(o.description);
      const narrative = objectiveNarrative(m, o.kind, o.targets, o.key);
      if (
        !equal(o.title, narrative.title) ||
        !equal(o.description, narrative.description) ||
        !equal(o.assumptions, narrative.assumptions)
      )
        invalid("目的の文章・提案が上流事実と一致しません。");
      for (const a of o.assumptions) checkProposal(a);
      validateScenarioCondition(m, o.successCondition, nodeKinds, run);
      validateScenarioCondition(m, o.failureCondition, nodeKinds, run);
      if (
        !conditionRequires(o.successCondition, targetAction(o.kind, o.targets))
      )
        invalid("成功条件が目的対象の行為を必須としていません。");
      const hasGm = (c: ScenarioCondition): boolean =>
        c.kind === "gm-adjudication"
          ? true
          : c.kind === "all"
            ? c.conditions.some(hasGm)
            : c.kind === "any"
              ? c.conditions.every(hasGm)
              : false;
      if (requiresAdjudication(o.kind) && !hasGm(o.successCondition))
        invalid(
          "必要なGM判断が明示されていません。",
          "SCENARIO_GM_ASSUMPTION_REQUIRED",
        );
      if (
        new Set(o.prerequisites).size !== o.prerequisites.length ||
        o.prerequisites.some((key) => !byKey.has(key))
      )
        invalid("Objective前提が不正です。");
    }
    if (p.selectedTemplateId !== p.objectives[0].templateId)
      invalid("選択Templateと主要目的が一致しません。");
    const clues = new Map(p.clues.map((c) => [c.key, c]));
    for (const c of p.clues) {
      run.tick();
      exact(c, [
        "key",
        "title",
        "description",
        "source",
        "reveals",
        "relatedObjectiveKeys",
        "prerequisites",
        "acquisitionCondition",
        "reliability",
      ]);
      if (!["gm-proposal", "confirmed-fact"].includes(c.reliability))
        invalid("Clueの事実・提案区分が不正です。");
      if (c.source.kind === "gm-briefing") exact(c.source, ["kind"]);
      else {
        checkRef(c.source);
        const rooms = referenceRooms(m, c.source, run);
        if (!rooms.some((r) => reachable.has(r)))
          invalid(
            "Clue情報源へ到達できません。",
            "SCENARIO_CLUE_SOURCE_UNREACHABLE",
          );
      }
      for (const r of c.reveals) checkRef(r);
      if (
        !c.reveals.length ||
        !c.relatedObjectiveKeys.length ||
        new Set(c.relatedObjectiveKeys).size !==
          c.relatedObjectiveKeys.length ||
        c.relatedObjectiveKeys.some((key) => !byKey.has(key))
      )
        invalid("Clueの対象・関連目的が不正です。");
      for (const key of c.relatedObjectiveKeys)
        if (
          !c.reveals.some((r) =>
            byKey
              .get(key)!
              .targets.some((t) => referenceKey(t) === referenceKey(r)),
          )
        )
          invalid("Clueが関連目的の事実を示していません。");
      if (
        new Set(c.prerequisites).size !== c.prerequisites.length ||
        c.prerequisites.some((key) => !clues.has(key))
      )
        invalid("Clue前提が不正です。");
      if (
        c.reliability === "confirmed-fact" &&
        (c.source.kind !== "room" ||
          c.reveals.some(
            (r) =>
              !referenceRooms(m, r, run).includes(
                c.source.kind === "room" ? c.source.roomKey : "",
              ),
          ))
      )
        invalid("未定義の知識・事件・情報提供を確定事実にできません。");
      checkText(c.title);
      checkText(c.description);
      const n = clueNarrative(m, c);
      if (!equal(n.title, c.title) || !equal(n.description, c.description))
        invalid("Clueの文章が事実・提案と一致しません。");
      validateScenarioCondition(m, c.acquisitionCondition, nodeKinds, run);
      // Acquisition must retain the source's physical/runtime action; other information gates may be AND/OR expressions.
      if (
        c.source.kind === "room" &&
        !conditionRequires(c.acquisitionCondition, {
          kind: "room-visited",
          roomKey: c.source.roomKey,
        })
      )
        invalid("Clue取得が所在部屋の訪問を必要としていません。");
      if (
        c.source.kind === "entity" &&
        !conditionRequires(c.acquisitionCondition, {
          kind: "entity-contacted",
          entityKey: c.source.entityKey,
        })
      )
        invalid("Clue取得が情報源への接触を必要としていません。");
      if (
        c.source.kind === "encounter" &&
        !conditionRequires(c.acquisitionCondition, {
          kind: "encounter-resolved",
          encounterKey: c.source.encounterKey,
        })
      )
        invalid("Clue取得がEncounterの解決を必要としていません。");
      if (
        c.source.kind !== "gm-briefing" &&
        !conditionRequires(c.acquisitionCondition, sourceCondition(m, c.source))
      )
        invalid("Clue取得条件が情報源の所在地・行為と一致しません。");
    }
    for (const e of p.events) {
      run.tick();
      exact(e, [
        "key",
        "kind",
        "title",
        "description",
        "trigger",
        "references",
        "suggestedOutcome",
      ]);
      if (
        e.kind !== "enter-location" ||
        e.references.length !== 1 ||
        e.references[0].kind !== "room"
      )
        invalid("v1 Eventは部屋訪問の候補に限定します。");
      for (const r of e.references) checkRef(r);
      checkText(e.title);
      checkText(e.description);
      const room = e.references[0],
        name = referenceName(m, room);
      if (
        !equal(e.title, gmText("event-title", [room], `${name}の訪問候補`)) ||
        !equal(
          e.description,
          gmText(
            "event-description",
            [room],
            `${name}を訪問した際に関連目的の状況を確認する。自動的なゲーム状態変更は行わない。`,
          ),
        )
      )
        invalid("Eventの文章が実際の参照と一致しません。");
      checkProposal(e.suggestedOutcome);
      validateScenarioCondition(m, e.trigger, nodeKinds, run);
      if (
        !conditionRequires(e.trigger, {
          kind: "room-visited",
          roomKey:
            e.references[0].kind === "room" ? e.references[0].roomKey : "",
        })
      )
        invalid("Eventが所在部屋の訪問に対応しません。");
    }
    const expectedHook = makeHook(p.objectives[0]);
    if (!equal(p.hooks, [expectedHook]))
      invalid("導入が主要目的・GM提案と一致しません。");
    for (const h of p.hooks) {
      checkText(h.title);
      checkText(h.description);
      for (const a of h.assumptions) checkProposal(a);
    }
    if (!equal(p.resolutions, makeResolutions(p.objectives)))
      invalid(
        "終了条件が主要目的・副次目的・GM選択規則と一致しません。",
        "SCENARIO_RESOLUTION_INVALID",
      );
    const core: ScenarioCore = {
        startingRoomKey: p.startingLocation.roomKey,
        selectedTemplateId: p.selectedTemplateId,
        objectives: p.objectives,
        clues: p.clues,
        events: p.events,
        hooks: p.hooks,
        resolutions: p.resolutions,
      },
      expected = finalizeScenarioPlan(
        m,
        core,
        p.execution.scenarioAttemptIndex,
        run,
      );
    if (
      !p.objectives.every((o) =>
        expected.progression.potentiallyAvailableNodeKeys.includes(o.key),
      )
    )
      invalid(
        "目的の条件・手掛かりに成立経路がありません。",
        "SCENARIO_REQUIRED_CLUE_MISSING",
      );
    if (
      !expected.progression.potentiallyAvailableNodeKeys.includes(
        expected.resolutions.find((r) => r.kind === "success")!.key,
      )
    )
      invalid("成功Resolutionへ進行できません。");
    if (!equal(p, expected))
      invalid(
        "識別情報・進行構造・Guide・公開Projection・統計の独立再計算結果と一致しません。",
      );
  } catch (e) {
    if (e instanceof ScenarioStop) {
      if (e.status !== "invalid-input") throw e;
      return e.issue;
    }
    return scenarioIssue(
      "SCENARIO_PLAN_INVALID",
      e instanceof Error ? e.message : "Scenario Planの形式が不正です。",
    );
  }
}
export async function validateScenarioPlan(
  context: GenerationContext,
  composition: unknown,
  graph: unknown,
  placement: unknown,
  corridors: unknown,
  factions: unknown,
  contents: unknown,
  scenario: unknown,
): Promise<ScenarioValidationResult> {
  const run = new ScenarioRun(context);
  try {
    if (!isGenerationContext(context))
      throw new ScenarioStop(
        "invalid-input",
        scenarioIssue(
          "SCENARIO_INVALID_CONTEXT",
          "構築済みContextが必要です。",
        ),
      );
    const model = await prepareScenarioModel(
        context,
        composition,
        graph,
        placement,
        corridors,
        factions,
        contents,
        run,
      ),
      issue = validateScenarioUsingModel(model, scenario, run);
    if (issue) run.report(issue, "error", true, "INVALID");
    return {
      valid: !issue,
      diagnostics: run.diagnostics,
      metrics: run.metrics,
    };
  } catch (e) {
    const stop =
      e instanceof ScenarioStop
        ? e
        : new ScenarioStop(
            "invalid-input",
            scenarioIssue(
              "SCENARIO_INVALID_INPUT",
              e instanceof Error ? e.message : "入力が不正です。",
            ),
          );
    run.report(
      stop.issue,
      "error",
      true,
      stop.status === "invalid-input" ? "INVALID" : "NOT_EVALUATED",
    );
    return { valid: false, diagnostics: run.diagnostics, metrics: run.metrics };
  }
}
