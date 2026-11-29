import type { GenerationContext } from "../context";
import { isGenerationContext } from "../context";
import { canonicalSerialize, compareIds } from "../canonical";
import { record } from "../profile";
import { normalizePieceOrder, prepareGraphInput } from "./input";
import type { GraphModel } from "./model";
import { buildGraphModel } from "./model";
import type {
  DungeonGraphPlan,
  GraphIssue,
  GraphValidationResult,
} from "./types";
import {
  GRAPH_SCHEMA_VERSION,
  DUNGEON_GRAPH_VERSION,
  GRAPH_LIMITS,
} from "./types";
import { GraphRun, GraphStop } from "./runtime";
import { GraphState, isGraphChange } from "./state";
import { graphEdgeKey, normalizeEdgeEndpoints } from "./graphUtils";
import { finalizeGraph } from "./plan";
const invalid = (message: string): GraphIssue => ({
  code: "GRAPH_PLAN_INVALID",
  message,
});
export function normalizeGraphOrder(value: unknown): DungeonGraphPlan {
  const p = JSON.parse(canonicalSerialize(value)) as DungeonGraphPlan;
  p.vertices.sort((a, b) => compareIds(a.roomKey, b.roomKey));
  for (const v of p.vertices) {
    normalizePieceOrder(v.eligiblePieceCandidates);
    v.neighborRoomKeys.sort(compareIds);
    v.normalNeighborRoomKeys.sort(compareIds);
  }
  for (const e of p.edges) {
    [e.sourceRoomKey, e.targetRoomKey] = normalizeEdgeEndpoints(
      e.sourceRoomKey,
      e.targetRoomKey,
    );
    e.satisfiedAdjacencyRuleIds.sort(compareIds);
  }
  p.edges.sort((a, b) => compareIds(a.key, b.key));
  for (const d of p.constraintEvaluation.requiredDemands)
    d.satisfiedByEdgeKeys.sort(compareIds);
  p.constraintEvaluation.requiredDemands.sort((a, b) =>
    compareIds(
      JSON.stringify([a.ruleId, a.sourceRoomKey]),
      JSON.stringify([b.ruleId, b.sourceRoomKey]),
    ),
  );
  p.statistics.degreeDistribution.sort((a, b) => a.degree - b.degree);
  p.statistics.normalDegreeDistribution.sort((a, b) => a.degree - b.degree);
  return p;
}
export function validateGraphUsingModel(
  model: GraphModel,
  value: unknown,
  run: GraphRun,
  generated = false,
): GraphIssue | undefined {
  try {
    let p: DungeonGraphPlan;
    try {
      p = normalizeGraphOrder(value);
    } catch (e) {
      if (generated)
        throw new GraphStop("budget-exceeded", {
          code: "GRAPH_PLAN_SIZE_LIMIT",
          message: "グラフPlanのJSON出力上限に達しました。",
        });
      throw e;
    }
    const text = canonicalSerialize(p);
    run.tick(1 + Math.ceil(text.length / 1024));
    if (new TextEncoder().encode(text).length > GRAPH_LIMITS.planBytes) {
      if (generated)
        throw new GraphStop("budget-exceeded", {
          code: "GRAPH_PLAN_SIZE_LIMIT",
          message: "グラフPlanは20 MiBまでです。",
        });
      return invalid("グラフPlanは20 MiBまでです。");
    }
    record(p);
    if (
      p.schemaVersion !== GRAPH_SCHEMA_VERSION ||
      p.graphVersion !== DUNGEON_GRAPH_VERSION
    )
      return invalid("未対応のグラフPlanバージョンです。");
    if (p.compositionIdentity !== model.identity)
      return {
        code: "GRAPH_COMPOSITION_IDENTITY_MISMATCH",
        message: "構成Planの識別情報が一致しません。",
      };
    if (
      canonicalSerialize(p.inputFingerprint) !==
      canonicalSerialize(model.context.recipe.inputFingerprint)
    )
      return {
        code: "GRAPH_INPUT_FINGERPRINT_MISMATCH",
        message: "入力のFingerprintが一致しません。",
      };
    if (
      p.execution.seed !== model.context.recipe.seed ||
      p.execution.generatorVersion !== model.context.recipe.generatorVersion ||
      p.execution.compositionVersion !== model.composition.compositionVersion ||
      p.execution.compositionAttemptIndex !==
        model.composition.execution.attemptIndex ||
      canonicalSerialize(p.execution.randomVersion) !==
        canonicalSerialize(model.context.recipe.randomVersion) ||
      !Number.isSafeInteger(p.execution.graphAttemptIndex) ||
      p.execution.graphAttemptIndex < 0
    )
      return invalid("シードまたは工程バージョン・試行番号が一致しません。");
    if (
      p.vertices.length !== model.composition.roomCount ||
      p.vertices.some((v, i) => v.roomKey !== model.composition.rooms[i].key)
    )
      return invalid("構成Planの全部屋と頂点集合が一致しません。");
    const n = model.composition.roomCount,
      k = p.edges.length - (n - 1),
      settings = model.context.settings.topology;
    if (
      k < settings.additionalConnectionCount.min ||
      k > settings.additionalConnectionCount.max
    )
      return {
        code: "GRAPH_EDGE_COUNT_INFEASIBLE",
        message: "追加接続数がProfile範囲外です。",
      };
    const state = new GraphState(model, p.edges.length, run),
      order = [...p.edges].sort(
        (a, b) => a.generationIndex - b.generationIndex,
      );
    for (let i = 0; i < order.length; i++) {
      run.tick();
      const edge = order[i];
      if (
        edge.generationIndex !== i ||
        edge.key !== graphEdgeKey(edge.sourceRoomKey, edge.targetRoomKey)
      )
        return invalid("辺のキーまたは生成順序が不正です。");
      const candidate = model.byKey.get(edge.key);
      if (!candidate)
        return {
          code: "GRAPH_FORBIDDEN_ADJACENCY",
          message: "潜在グラフに存在しない辺です。",
          context: { edgeKey: edge.key },
        };
      if (edge.reason === "required-adjacency") {
        if (
          !model.edgeDemands[candidate.index].some(
            (d) => state.demandCounts[d] === 0,
          )
        )
          return invalid("必須隣接由来の辺が未充足要求を満たしていません。");
      } else if (edge.reason === "connectivity") {
        if (edge.type === "secret" || state.demandCounts.some((n) => n === 0))
          return invalid("通常連結性を確保する辺の由来が不正です。");
        const components = state.components();
        if (
          components.some(
            (c) => c.includes(candidate.a) && c.includes(candidate.b),
          )
        )
          return invalid(
            "連結性由来の辺が異なる通常連結成分を結んでいません。",
          );
      } else if (edge.reason === "additional-connection") {
        if (
          state.demandCounts.some((n) => n === 0) ||
          state.components().length !== 1
        )
          return invalid(
            "追加辺より前に必須隣接と通常連結性を確保する必要があります。",
          );
      } else return invalid("辺の由来が不正です。");
      const change = state.add(candidate, edge.type, edge.reason);
      if (!isGraphChange(change)) return change;
    }
    if (state.components().length !== 1)
      return {
        code: "GRAPH_NORMAL_CONNECTIVITY_UNSATISFIED",
        message: "秘密接続を除くと連結していません。",
      };
    if (state.demandCounts.some((n) => n === 0))
      return {
        code: "GRAPH_REQUIRED_ADJACENCY_UNSATISFIED",
        message: "必須隣接条件を満たしていません。",
      };
    const expected = finalizeGraph(state, p.execution.graphAttemptIndex);
    if (canonicalSerialize(expected) !== text)
      return invalid(
        "次数・Piece・Connector・条件評価・統計が再計算結果と一致しません。",
      );
  } catch (e) {
    if (e instanceof GraphStop) throw e;
    return invalid(
      e instanceof Error ? e.message : "グラフPlanの形式が不正です。",
    );
  }
}
export async function validateDungeonGraphPlan(
  context: GenerationContext,
  composition: unknown,
  graph: unknown,
): Promise<GraphValidationResult> {
  const run = new GraphRun(context);
  try {
    if (!isGenerationContext(context))
      throw new GraphStop(
        "invalid-input",
        invalid("構築済みGeneration Contextが必要です。"),
      );
    const input = await prepareGraphInput(context, composition, run),
      model = buildGraphModel(context, input.composition, input.identity, run),
      issue = validateGraphUsingModel(model, graph, run);
    if (issue) run.report(issue, "error", true, "INVALID");
    return {
      valid: !issue,
      diagnostics: run.diagnostics,
      metrics: run.metrics,
    };
  } catch (e) {
    const error =
      e instanceof GraphStop ? e.issue : invalid((e as Error).message);
    run.report(
      error,
      "error",
      true,
      e instanceof GraphStop && e.status === "budget-exceeded"
        ? "NOT_EVALUATED"
        : "INVALID",
    );
    return { valid: false, diagnostics: run.diagnostics, metrics: run.metrics };
  }
}
