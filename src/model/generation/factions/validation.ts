import { isGenerationContext } from "../context";
import type { GenerationContext } from "../context";
import { canonicalSerialize, compareIds } from "../canonical";
import { RELATION_KINDS } from "../../factionState";
import { FACTION_LIMITS as DOMAIN_FACTION_LIMITS } from "../../faction";
import { FactionRun, FactionStop, factionIssue } from "./runtime";
import { prepareFactionModel } from "./model";
import type { FactionModel } from "./model";
import { finalizeFactionPlan, controlFactions } from "./plan";
import { FACTION_LIMITS } from "./types";
import type {
  FactionTerritoryPlan,
  FactionTerritoryValidationResult,
  FactionIssue,
} from "./types";
export function normalizeFactionOrder(value: unknown): FactionTerritoryPlan {
  const p = JSON.parse(canonicalSerialize(value)) as FactionTerritoryPlan;
  p.factions.sort((a, b) => compareIds(a.key, b.key));
  for (const f of p.factions) f.territorySeedRoomKeys.sort(compareIds);
  p.relations.sort(
    (a, b) =>
      compareIds(a.sourceFactionKey, b.sourceFactionKey) ||
      compareIds(a.targetFactionKey, b.targetFactionKey),
  );
  p.roomControls.sort((a, b) => compareIds(a.roomKey, b.roomKey));
  for (const c of p.roomControls)
    if (c.status === "contested") c.contenderFactionKeys.sort(compareIds);
  // Derived arrays are canonical outputs, never silently repaired here.
  return p;
}
export function validateFactionsUsingModel(
  model: FactionModel,
  value: unknown,
  run: FactionRun,
  generated = false,
): FactionIssue | undefined {
  try {
    const text = canonicalSerialize(value);
    run.tick(1 + Math.ceil(text.length / 1024));
    if (new TextEncoder().encode(text).length > FACTION_LIMITS.planBytes) {
      const issue = factionIssue(
        "FACTION_PLAN_SIZE_LIMIT",
        "Planは4 MiBまでです。",
      );
      if (generated) throw new FactionStop("budget-exceeded", issue);
      return issue;
    }
    const p = normalizeFactionOrder(value),
      config = model.context.settings.factions,
      keys = new Set<string>(),
      definitions = new Set<string>(),
      seeds = new Set<string>(),
      roomKeys = new Set(model.graph.vertices.map((v) => v.roomKey)),
      candidateByKey = new Map<string, FactionModel["candidates"][number]>();
    if (
      !Number.isSafeInteger(p.execution.factionAttemptIndex) ||
      p.execution.factionAttemptIndex < 0
    )
      return factionIssue("FACTION_PLAN_INVALID", "試行番号が不正です。");
    if (p.corridorIdentity !== model.corridorIdentity)
      return factionIssue(
        "FACTION_CORRIDOR_IDENTITY_MISMATCH",
        "Corridor Planの識別情報が一致しません。",
      );
    if (
      config.enabled
        ? p.factions.length < config.factionCount.min ||
          p.factions.length > config.factionCount.max
        : p.factions.length !== 0
    )
      return factionIssue(
        "FACTION_COUNT_INFEASIBLE",
        "Faction数が設定と一致しません。",
      );
    const controls = new Map(p.roomControls.map((c) => [c.roomKey, c]));
    if (
      controls.size !== p.roomControls.length ||
      controls.size !== roomKeys.size ||
      [...controls.keys()].some((k) => !roomKeys.has(k))
    )
      return factionIssue(
        "FACTION_ROOM_UNASSIGNED",
        "全部屋に一意なRoom Controlが必要です。",
      );
    for (const f of p.factions) {
      run.tick();
      const candidate = model.candidates.find(
        (c) => c.definition.id === f.factionDefinitionId,
      );
      if (
        !/^faction-[0-9]{4}$/.test(f.key) ||
        keys.has(f.key) ||
        definitions.has(f.factionDefinitionId) ||
        !candidate
      )
        return factionIssue(
          "FACTION_NO_ELIGIBLE_DEFINITION",
          "Factionのキー・Definition・選択条件が不正です。",
        );
      keys.add(f.key);
      definitions.add(f.factionDefinitionId);
      candidateByKey.set(f.key, candidate);
      if (f.territorySeedRoomKeys.length !== 1)
        return factionIssue(
          "FACTION_SEED_CONFLICT",
          "v1では一Factionに主要Seed一件が必要です。",
        );
      const seed = f.territorySeedRoomKeys[0],
        c = controls.get(seed);
      if (
        seeds.has(seed) ||
        !candidate.eligible.has(seed) ||
        c?.status !== "controlled" ||
        c.controllerFactionKey !== f.key
      )
        return factionIssue(
          "FACTION_SEED_CONFLICT",
          "主要Seedは固有かつ適合する自勢力の支配部屋が必要です。",
        );
      seeds.add(seed);
      if (f.headquartersRoomKey !== null) {
        const h = controls.get(f.headquartersRoomKey);
        if (
          !candidate.eligible.has(f.headquartersRoomKey) ||
          h?.status !== "controlled" ||
          h.controllerFactionKey !== f.key
        )
          return factionIssue(
            "FACTION_NO_HEADQUARTERS",
            "本拠地候補が自勢力の適合支配部屋ではありません。",
          );
      }
    }
    for (const c of p.roomControls) {
      run.tick();
      if (!["controlled", "contested", "unclaimed"].includes(c.status))
        return factionIssue("FACTION_PLAN_INVALID", "支配状態が不正です。");
      if (
        c.status === "unclaimed" &&
        config.enabled &&
        !config.allowUnclaimedRooms
      )
        return factionIssue(
          "FACTION_UNCLAIMED_FORBIDDEN",
          "未支配部屋が禁止されています。",
        );
      if (
        c.status === "contested" &&
        (!config.enabled ||
          !config.allowContestedRooms ||
          c.contenderFactionKeys.length < 2 ||
          c.contenderFactionKeys.length > DOMAIN_FACTION_LIMITS.contesting ||
          new Set(c.contenderFactionKeys).size !==
            c.contenderFactionKeys.length)
      )
        return factionIssue(
          "FACTION_CONTESTED_FORBIDDEN",
          "係争状態・参加数が不正です。",
        );
      for (const k of controlFactions(c)) {
        run.tick();
        if (!candidateByKey.get(k)?.eligible.has(c.roomKey))
          return factionIssue(
            "FACTION_ROOM_INELIGIBLE",
            "支配・係争Factionが部屋に適合しません。",
            { factionKey: k, roomKey: c.roomKey },
          );
      }
      const expected =
        c.status === "unclaimed"
          ? { roomKey: c.roomKey, status: c.status }
          : c.status === "controlled"
            ? {
                roomKey: c.roomKey,
                status: c.status,
                controllerFactionKey: c.controllerFactionKey,
              }
            : {
                roomKey: c.roomKey,
                status: c.status,
                contenderFactionKeys: c.contenderFactionKeys,
              };
      if (canonicalSerialize(c) !== canonicalSerialize(expected))
        return factionIssue(
          "FACTION_PLAN_INVALID",
          "Room Controlに状態と矛盾する属性があります。",
        );
    }
    const pairs = new Set<string>();
    for (const r of p.relations) {
      run.tick();
      const pair = JSON.stringify([r.sourceFactionKey, r.targetFactionKey]);
      if (
        !keys.has(r.sourceFactionKey) ||
        !keys.has(r.targetFactionKey) ||
        compareIds(r.sourceFactionKey, r.targetFactionKey) >= 0 ||
        pairs.has(pair) ||
        !RELATION_KINDS.includes(r.relation)
      )
        return factionIssue(
          "FACTION_RELATION_INVALID",
          "関係の参照・種別・順序・重複が不正です。",
        );
      pairs.add(pair);
    }
    const expected = finalizeFactionPlan(
      model,
      p.factions,
      p.relations,
      p.roomControls,
      p.execution.factionAttemptIndex,
      run,
    );
    if (canonicalSerialize(expected) !== canonicalSerialize(p))
      return factionIssue(
        "FACTION_PLAN_INVALID",
        "識別情報・通常物理グラフ・Frontier・統計の独立再計算結果と一致しません。",
      );
  } catch (e) {
    if (e instanceof FactionStop) throw e;
    return factionIssue(
      "FACTION_PLAN_INVALID",
      e instanceof Error ? e.message : "Planが不正です。",
    );
  }
}
export async function validateFactionTerritoryPlan(
  context: GenerationContext,
  composition: unknown,
  graph: unknown,
  placement: unknown,
  corridors: unknown,
  factions: unknown,
): Promise<FactionTerritoryValidationResult> {
  const run = new FactionRun(context);
  try {
    if (!isGenerationContext(context))
      throw new FactionStop(
        "invalid-input",
        factionIssue(
          "FACTION_INVALID_CONTEXT",
          "構築済みGeneration Contextが必要です。",
        ),
      );
    const model = await prepareFactionModel(
        context,
        composition,
        graph,
        placement,
        corridors,
        run,
      ),
      issue = validateFactionsUsingModel(model, factions, run);
    if (issue) run.report(issue, "error", true, "INVALID");
    return {
      valid: !issue,
      diagnostics: run.diagnostics,
      metrics: run.metrics,
    };
  } catch (e) {
    const stop =
      e instanceof FactionStop
        ? e
        : new FactionStop(
            "invalid-input",
            factionIssue(
              "FACTION_INVALID_INPUT",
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
