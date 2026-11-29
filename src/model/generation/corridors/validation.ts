import type { GenerationContext } from "../context";
import { isGenerationContext } from "../context";
import { canonicalSerialize, compareIds } from "../canonical";
import type {
  CorridorPlan,
  CorridorValidationResult,
  RoutingIssue,
} from "./types";
import {
  ROUTING_LIMITS,
  CORRIDOR_SCHEMA_VERSION,
  CORRIDOR_GENERATION_VERSION,
} from "./types";
import { RoutingRun, RoutingStop, routingIssue } from "./runtime";
import { prepareCorridorModel } from "./model";
import type { CorridorModel } from "./model";
import { CorridorSearchState } from "./state";
import { finalizeCorridors } from "./plan";
export function normalizeCorridorOrder(value: unknown): CorridorPlan {
  const p = JSON.parse(canonicalSerialize(value)) as CorridorPlan;
  p.connections.sort((a, b) => compareIds(a.edgeKey, b.edgeKey));
  p.network.cells.sort(
    (a, b) => a.y - b.y || a.x - b.x || compareIds(a.type, b.type),
  );
  for (const c of p.network.cells) c.sourceConnectionIds.sort(compareIds);
  p.network.openings.sort(
    (a, b) =>
      compareIds(a.edgeKey, b.edgeKey) ||
      compareIds(a.roomKey, b.roomKey) ||
      compareIds(a.connectorId, b.connectorId),
  );
  p.physicalAdjacency.sort(
    (a, b) =>
      compareIds(a.sourceRoomKey, b.sourceRoomKey) ||
      compareIds(a.targetRoomKey, b.targetRoomKey) ||
      compareIds(a.visibility, b.visibility),
  );
  for (const a of p.physicalAdjacency) a.forbiddenRuleIds.sort(compareIds);
  return p;
}
export function validateCorridorsUsingModel(
  model: CorridorModel,
  value: unknown,
  run: RoutingRun,
  generated = false,
): RoutingIssue | undefined {
  try {
    let p: CorridorPlan;
    try {
      p = normalizeCorridorOrder(value);
    } catch (e) {
      if (generated)
        throw new RoutingStop(
          "budget-exceeded",
          routingIssue(
            "ROUTING_PLAN_SIZE_LIMIT",
            "通路PlanのJSON上限に達しました。",
          ),
        );
      throw e;
    }
    const text = canonicalSerialize(p);
    run.tick(1 + Math.ceil(text.length / 1024));
    if (new TextEncoder().encode(text).length > ROUTING_LIMITS.planBytes) {
      if (generated)
        throw new RoutingStop(
          "budget-exceeded",
          routingIssue("ROUTING_PLAN_SIZE_LIMIT", "通路Planは20 MiBまでです。"),
        );
      return routingIssue("ROUTING_PLAN_INVALID", "通路Planは20 MiBまでです。");
    }
    if (
      p.schemaVersion !== CORRIDOR_SCHEMA_VERSION ||
      p.routingVersion !== CORRIDOR_GENERATION_VERSION
    )
      return routingIssue(
        "ROUTING_PLAN_INVALID",
        "通路Planのバージョンが不正です。",
      );
    if (
      p.placementIdentity !== model.placementIdentity ||
      p.graphIdentity !== model.upstream.graphIdentity ||
      p.compositionIdentity !== model.upstream.compositionIdentity
    )
      return routingIssue(
        "ROUTING_PLACEMENT_IDENTITY_MISMATCH",
        "上流Planの識別情報が一致しません。",
      );
    if (
      !Number.isSafeInteger(p.execution.routingAttemptIndex) ||
      p.execution.routingAttemptIndex < 0 ||
      p.connections.length !== model.edges.length ||
      p.connections.some((r, i) => r.edgeKey !== model.edges[i].edgeKey)
    )
      return routingIssue(
        "ROUTING_PLAN_INVALID",
        "Routing試行番号または全論理辺の集合が不正です。",
      );
    const state = new CorridorSearchState(model, run);
    for (const r of p.connections) {
      run.tick();
      const issue = state.register(r);
      if (issue) return issue;
    }
    const expected = finalizeCorridors(state, p.execution.routingAttemptIndex);
    if ("code" in expected) return expected;
    if (canonicalSerialize(expected) !== text)
      return routingIssue(
        "ROUTING_PLAN_INVALID",
        "Geometry・所有者・マスク・到達性・統計・識別情報の再計算結果と一致しません。",
      );
  } catch (e) {
    if (e instanceof RoutingStop) throw e;
    return routingIssue(
      "ROUTING_PLAN_INVALID",
      e instanceof Error ? e.message : "通路Planの形式が不正です。",
    );
  }
}
export async function validateCorridorPlan(
  context: GenerationContext,
  composition: unknown,
  graph: unknown,
  placement: unknown,
  corridors: unknown,
): Promise<CorridorValidationResult> {
  const run = new RoutingRun(context);
  try {
    if (!isGenerationContext(context))
      throw new RoutingStop(
        "invalid-input",
        routingIssue(
          "ROUTING_INVALID_CONTEXT",
          "構築済みGeneration Contextが必要です。",
        ),
      );
    const model = await prepareCorridorModel(
        context,
        composition,
        graph,
        placement,
        run,
      ),
      issue = validateCorridorsUsingModel(model, corridors, run);
    if (issue) run.report(issue, "error", true, "INVALID");
    return {
      valid: !issue,
      diagnostics: run.diagnostics,
      metrics: run.metrics,
    };
  } catch (e) {
    const stop =
      e instanceof RoutingStop
        ? e
        : new RoutingStop(
            "invalid-input",
            routingIssue(
              "ROUTING_PLAN_INVALID",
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
