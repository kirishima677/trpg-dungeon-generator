import { canonicalSerialize, compareIds } from "../canonical";
import type { ScenarioModel } from "./model";
import { normalDistances } from "./model";
import { ScenarioStop, scenarioIssue } from "./runtime";
import type { ScenarioRun } from "./runtime";
import type {
  ScenarioCondition,
  ScenarioCore,
  ScenarioProgressionGraph,
  ScenarioDependency,
  ScenarioProgressionNode,
} from "./types";
import { SCENARIO_LIMITS } from "./types";
const fail = (message: string, code = "SCENARIO_CONDITION_INVALID"): never => {
  throw new ScenarioStop("invalid-input", scenarioIssue(code, message));
};
export function conditionNodeReferences(
  c: ScenarioCondition,
  required = true,
): { key: string; required: boolean }[] {
  if (c.kind === "all" || c.kind === "any")
    return c.conditions.flatMap((child) =>
      conditionNodeReferences(
        child,
        required && (c.kind === "all" || c.conditions.length === 1),
      ),
    );
  if (c.kind === "clue-acquired") return [{ key: c.clueKey, required }];
  if (c.kind === "objective-completed")
    return [{ key: c.objectiveKey, required }];
  if (c.kind === "event-triggered") return [{ key: c.eventKey, required }];
  return [];
}
/** Entailment of a positive action in monotone AND/OR formulae, without flattening OR into AND. */
export function conditionRequires(
  c: ScenarioCondition,
  action: ScenarioCondition,
): boolean {
  if (canonicalSerialize(c) === canonicalSerialize(action)) return true;
  return c.kind === "all"
    ? c.conditions.some((child) => conditionRequires(child, action))
    : c.kind === "any"
      ? c.conditions.every((child) => conditionRequires(child, action))
      : false;
}
export function validateScenarioCondition(
  model: ScenarioModel,
  c: ScenarioCondition,
  nodeKinds: ReadonlyMap<string, string>,
  run: ScenarioRun,
): void {
  let nodes = 0;
  const visit = (value: ScenarioCondition, depth: number) => {
    run.tick();
    run.metrics.conditionEvaluations++;
    if (
      ++nodes > SCENARIO_LIMITS.conditionNodes ||
      depth > SCENARIO_LIMITS.conditionDepth
    )
      fail("条件の深度・ノード上限を超えています。");
    if (!value || typeof value !== "object" || Array.isArray(value))
      fail("条件はオブジェクトが必要です。");
    const r = value as unknown as Record<string, unknown>,
      keys = Object.keys(r).sort(compareIds),
      exact = (fields: string[]) => {
        if (
          canonicalSerialize(keys) !==
          canonicalSerialize(fields.sort(compareIds))
        )
          fail("条件に未知・不足の属性があります。");
      };
    switch (value.kind) {
      case "always":
        exact(["kind"]);
        return;
      case "all":
      case "any":
        exact(["kind", "conditions"]);
        if (!Array.isArray(value.conditions) || !value.conditions.length)
          fail("空のall/anyは許可しません。");
        for (const child of value.conditions) visit(child, depth + 1);
        return;
      case "gm-adjudication":
        exact(["kind", "description"]);
        if (
          typeof value.description !== "string" ||
          !value.description.trim() ||
          value.description.length > 20000
        )
          fail("GM判断条件には有効な説明が必要です。");
        return;
      case "room-visited":
        exact(["kind", "roomKey"]);
        if (!model.facts.roomsByKey.has(value.roomKey))
          fail("条件の部屋参照が不正です。");
        return;
      case "entity-contacted":
      case "entity-obtained": {
        exact(["kind", "entityKey"]);
        const e = model.facts.entitiesByKey.get(value.entityKey);
        if (
          !e ||
          (value.kind === "entity-contacted"
            ? !["npc", "monster"].includes(e.kind)
            : !["treasure", "object"].includes(e.kind))
        )
          fail("条件のEntity参照・種別が不正です。");
        return;
      }
      case "encounter-resolved":
        exact(["kind", "encounterKey"]);
        if (!model.facts.encountersByKey.has(value.encounterKey))
          fail("条件のEncounter参照が不正です。");
        return;
      case "clue-acquired":
        exact(["kind", "clueKey"]);
        if (nodeKinds.get(value.clueKey) !== "clue")
          fail("条件のClue参照が不正です。");
        return;
      case "objective-completed":
        exact(["kind", "objectiveKey"]);
        if (nodeKinds.get(value.objectiveKey) !== "objective")
          fail("条件のObjective参照が不正です。");
        return;
      case "event-triggered":
        exact(["kind", "eventKey"]);
        if (nodeKinds.get(value.eventKey) !== "event")
          fail("条件のEvent参照が不正です。");
        return;
      default:
        fail("条件種別が不正です。");
    }
  };
  visit(c, 1);
}
export function possibleCondition(
  model: ScenarioModel,
  c: ScenarioCondition,
  reachable: ReadonlySet<string>,
  available: ReadonlySet<string>,
  allowGm: boolean,
  run: ScenarioRun,
): boolean {
  run.tick();
  run.metrics.conditionEvaluations++;
  switch (c.kind) {
    case "always":
      return true;
    case "all":
      return c.conditions.every((v) =>
        possibleCondition(model, v, reachable, available, allowGm, run),
      );
    case "any":
      return c.conditions.some((v) =>
        possibleCondition(model, v, reachable, available, allowGm, run),
      );
    case "gm-adjudication":
      return allowGm;
    case "room-visited":
      return reachable.has(c.roomKey);
    case "entity-contacted":
    case "entity-obtained":
      return reachable.has(model.facts.entitiesByKey.get(c.entityKey)!.roomKey);
    case "encounter-resolved":
      return reachable.has(
        model.facts.encountersByKey.get(c.encounterKey)!.roomKey,
      );
    case "clue-acquired":
      return available.has(c.clueKey);
    case "objective-completed":
      return available.has(c.objectiveKey);
    case "event-triggered":
      return available.has(c.eventKey);
  }
}
const all = (conditions: ScenarioCondition[]): ScenarioCondition =>
  conditions.length === 1 ? conditions[0] : { kind: "all", conditions };
/** Conditions are authoritative; graph edges are typed explanatory projections, preserving OR alternatives. */
export function analyzeProgression(
  model: ScenarioModel,
  core: ScenarioCore,
  run: ScenarioRun,
): ScenarioProgressionGraph {
  const nodes: ScenarioProgressionNode[] = [
    ...core.hooks.map((h) => ({
      key: h.key,
      kind: "hook" as const,
      referenceKey: h.key,
      condition: { kind: "always" as const },
    })),
    ...core.clues.map((c) => ({
      key: c.key,
      kind: "clue" as const,
      referenceKey: c.key,
      condition: all([
        c.acquisitionCondition,
        ...c.prerequisites.map((key) => ({
          kind: "clue-acquired" as const,
          clueKey: key,
        })),
        ...(c.reliability === "gm-proposal"
          ? [
              {
                kind: "gm-adjudication" as const,
                description: "GMがこの情報提供案を採用する。",
              },
            ]
          : []),
      ]),
    })),
    ...core.events.map((e) => ({
      key: e.key,
      kind: "event" as const,
      referenceKey: e.key,
      condition: e.trigger,
    })),
    ...core.objectives.map((o) => ({
      key: o.key,
      kind: "objective" as const,
      referenceKey: o.key,
      condition: all([
        o.successCondition,
        ...o.prerequisites.map((key) => ({
          kind: "objective-completed" as const,
          objectiveKey: key,
        })),
      ]),
    })),
    ...core.resolutions.map((r) => ({
      key: r.key,
      kind: "resolution" as const,
      referenceKey: r.key,
      condition: r.condition,
    })),
  ].sort((a, b) => compareIds(a.key, b.key));
  if (nodes.length > SCENARIO_LIMITS.maxNodes)
    fail("進行ノード上限を超えています。");
  const kinds = new Map(nodes.map((n) => [n.key, n.kind]));
  if (kinds.size !== nodes.length) fail("進行ノードのキーが重複しています。");
  const edges = new Map<string, ScenarioDependency>();
  const add = (a: string, b: string, kind: ScenarioDependency["kind"]) => {
    run.tick();
    run.metrics.dependencyEvaluations++;
    if (a === b)
      fail("自己依存は許可しません。", "SCENARIO_OBJECTIVE_DEPENDENCY_CYCLE");
    if (!kinds.has(a) || !kinds.has(b)) fail("依存先ノードが存在しません。");
    edges.set(JSON.stringify([a, b, kind]), {
      prerequisiteNodeKey: a,
      dependentNodeKey: b,
      kind,
    });
  };
  for (const n of nodes) {
    validateScenarioCondition(model, n.condition, kinds, run);
    for (const r of conditionNodeReferences(n.condition))
      add(r.key, n.key, r.required ? "required" : "optional");
  }
  for (const h of core.hooks)
    for (const o of h.objectiveKeys) add(h.key, o, "informational");
  for (const c of core.clues)
    for (const o of c.relatedObjectiveKeys) add(c.key, o, "informational");
  const dependencies = [...edges.values()].sort(
      (a, b) =>
        compareIds(a.prerequisiteNodeKey, b.prerequisiteNodeKey) ||
        compareIds(a.dependentNodeKey, b.dependentNodeKey) ||
        compareIds(a.kind, b.kind),
    ),
    degree = new Map(nodes.map((n) => [n.key, 0])),
    adj = new Map(nodes.map((n) => [n.key, [] as string[]])),
    depth = new Map(nodes.map((n) => [n.key, 0]));
  for (const e of dependencies) {
    run.tick();
    if (e.kind !== "required") continue;
    degree.set(e.dependentNodeKey, degree.get(e.dependentNodeKey)! + 1);
    adj.get(e.prerequisiteNodeKey)!.push(e.dependentNodeKey);
  }
  const queue = nodes.filter((n) => degree.get(n.key) === 0).map((n) => n.key),
    order: string[] = [];
  while (queue.length) {
    run.tick();
    queue.sort(compareIds);
    const key = queue.shift()!;
    order.push(key);
    for (const next of adj.get(key)!) {
      run.tick();
      degree.set(next, degree.get(next)! - 1);
      depth.set(next, Math.max(depth.get(next)!, depth.get(key)! + 1));
      if (degree.get(next) === 0) queue.push(next);
    }
  }
  if (order.length !== nodes.length)
    fail(
      "必須進行条件が循環しています。",
      "SCENARIO_OBJECTIVE_DEPENDENCY_CYCLE",
    );
  const reachable = new Set(
    normalDistances(model, core.startingRoomKey, run).keys(),
  );
  const fixedPoint = (allowGm: boolean) => {
    const obtained = new Set<string>();
    for (let round = 0; round <= nodes.length; round++) {
      run.tick();
      let changed = false;
      for (const n of nodes) {
        run.tick();
        if (
          !obtained.has(n.key) &&
          possibleCondition(
            model,
            n.condition,
            reachable,
            obtained,
            allowGm,
            run,
          )
        ) {
          obtained.add(n.key);
          changed = true;
        }
      }
      if (!changed) return [...obtained].sort(compareIds);
    }
    fail("単調固定点計算が収束しません。");
  };
  return {
    nodes,
    dependencies,
    requiredTopologicalOrder: order,
    potentiallyAvailableNodeKeys: fixedPoint(true)!,
    withoutGmNodeKeys: fixedPoint(false)!,
    maxRequiredDepth: Math.max(0, ...depth.values()),
  };
}
