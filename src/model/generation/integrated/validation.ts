import { canonicalSerialize, deepFreeze } from "../canonical";
import { isGenerationContext } from "../context";
import type { GenerationContext } from "../context";
import { ScenarioRun, ScenarioStop } from "../scenario/runtime";
import { prepareScenarioModel } from "../scenario/model";
import { validateScenarioUsingModel } from "../scenario/validation";
import {
  GENERATION_STAGES,
  INTEGRATED_GENERATION_VERSION,
  INTEGRATED_RETRY_VERSION,
  INTEGRATED_BUDGET_VERSION,
} from "./types";
import type {
  GenerationPlans,
  GenerationAttemptPath,
  IntegratedDungeonPlan,
  IntegratedGenerationStatistics,
  IntegratedValidationResult,
  IntegratedGenerationOptions,
} from "./types";
import {
  generationIdentity,
  IntegratedRun,
  IntegratedStop,
  integratedDiagnostic,
} from "./runtime";
import type { GenerationWorkBudget } from "../workBudget";
const verifiedPlans = new WeakMap<object, GenerationContext>();
/** Certificates only apply to the same immutable Plan and Context in this process. */
export const isVerifiedIntegratedPlan = (
  context: GenerationContext,
  plan: IntegratedDungeonPlan,
) => verifiedPlans.get(plan) === context;
export const integratedStatistics = (
  p: GenerationPlans,
): IntegratedGenerationStatistics => ({
  roomCount: p.placement.rooms.length,
  occupiedRoomCells: p.placement.rooms.reduce((n, r) => n + r.cells.length, 0),
  logicalEdges: p.graph.edges.length,
  corridorCells: p.routing.network.cells.length,
  sharedCorridorCells: p.routing.network.cells.filter(
    (c) => c.sourceConnectionIds.length > 1,
  ).length,
  secretConnections: p.routing.connections.filter((c) => c.type === "secret")
    .length,
  factions: p.faction.factions.length,
  controlledRooms: p.faction.roomControls.filter(
    (r) => r.status === "controlled",
  ).length,
  contestedRooms: p.faction.roomControls.filter((r) => r.status === "contested")
    .length,
  unclaimedRooms: p.faction.roomControls.filter((r) => r.status === "unclaimed")
    .length,
  encounters: p["encounter-entity"].encounters.length,
  entityGroups: p["encounter-entity"].entities.length,
  quantity: p["encounter-entity"].entities.reduce((n, e) => n + e.quantity, 0),
  objectives: p.scenario.objectives.length,
  clues: p.scenario.clues.length,
});
export const buildIntegratedPlan = (
  context: GenerationContext,
  recipeIdentity: string,
  plans: GenerationPlans,
  selectedAttempts: GenerationAttemptPath,
): IntegratedDungeonPlan =>
  deepFreeze({
    schemaVersion: "1.0.0",
    generatorVersion: INTEGRATED_GENERATION_VERSION,
    retryVersion: INTEGRATED_RETRY_VERSION,
    budgetVersion: INTEGRATED_BUDGET_VERSION,
    recipeIdentity,
    inputFingerprint: { ...context.recipe.inputFingerprint },
    plans,
    selectedAttempts: { ...selectedAttempts },
    statistics: integratedStatistics(plans),
  });
export async function validateIntegratedUsingRun(
  run: IntegratedRun,
  value: unknown,
  budget: GenerationWorkBudget = run.budget,
): Promise<void> {
  run.check();
  const serialized = canonicalSerialize(value);
  run.tick(1 + Math.ceil(serialized.length / 1024));
  const p = value as IntegratedDungeonPlan,
    fail = (message: string): never => {
      throw new IntegratedStop(
        "validation-failed",
        "GENERATION_INTEGRATED_PLAN_INVALID",
        message,
      );
    };
  if (
    !p ||
    p.schemaVersion !== "1.0.0" ||
    p.generatorVersion !== INTEGRATED_GENERATION_VERSION ||
    p.retryVersion !== INTEGRATED_RETRY_VERSION ||
    p.budgetVersion !== INTEGRATED_BUDGET_VERSION
  )
    fail("統合Planの版が一致しません。");
  const identity = await generationIdentity(run.context.recipe, (u) =>
    run.tick(u),
  );
  if (
    p.recipeIdentity !== identity ||
    canonicalSerialize(p.inputFingerprint) !==
      canonicalSerialize(run.context.recipe.inputFingerprint)
  )
    fail("Recipe Identityが一致しません。");
  if (
    canonicalSerialize(Object.keys(p.plans).sort()) !==
      canonicalSerialize([...GENERATION_STAGES].sort()) ||
    canonicalSerialize(Object.keys(p.selectedAttempts).sort()) !==
      canonicalSerialize([...GENERATION_STAGES].sort())
  )
    fail("工程集合が一致しません。");
  const plans = p.plans,
    actual = [
      plans.composition.execution.attemptIndex,
      plans.graph.execution.graphAttemptIndex,
      plans.placement.execution.placementAttemptIndex,
      plans.routing.execution.routingAttemptIndex,
      plans.faction.execution.factionAttemptIndex,
      plans["encounter-entity"].execution.encounterAttemptIndex,
      plans.scenario.execution.scenarioAttemptIndex,
    ];
  for (const [i, s] of GENERATION_STAGES.entries())
    if (
      !Number.isSafeInteger(p.selectedAttempts[s]) ||
      p.selectedAttempts[s] < 0 ||
      p.selectedAttempts[s] !== actual[i]
    )
      fail("選択したAttempt Pathと各Planが一致しません。");
  // The existing Scenario validator traverses all upstream validators. One complete chain avoids seven redundant traversals.
  const sr = new ScenarioRun(run.context, {
    budget,
    signal: run.options.signal,
  });
  try {
    const model = await prepareScenarioModel(
      run.context,
      plans.composition,
      plans.graph,
      plans.placement,
      plans.routing,
      plans.faction,
      plans["encounter-entity"],
      sr,
    );
    const issue = validateScenarioUsingModel(model, plans.scenario, sr);
    if (issue) fail(`${issue.code}: ${issue.message}`);
  } catch (e) {
    if (e instanceof ScenarioStop)
      throw new IntegratedStop(
        e.status === "budget-exceeded" || e.status === "cancelled"
          ? e.status
          : "validation-failed",
        e.status === "budget-exceeded"
          ? "GENERATION_VALIDATION_BUDGET_EXCEEDED"
          : e.status === "cancelled"
            ? "GENERATION_CANCELLED"
            : "GENERATION_INTEGRATED_PLAN_INVALID",
        e.message,
      );
    throw e;
  }
  run.check();
  if (
    canonicalSerialize(p) !==
    canonicalSerialize(
      buildIntegratedPlan(run.context, identity, plans, p.selectedAttempts),
    )
  )
    fail("統合Planの統計・派生情報・属性が一致しません。");
  if (Object.isFrozen(p)) verifiedPlans.set(p, run.context);
}
export async function validateIntegratedDungeonPlan(
  context: GenerationContext,
  plan: unknown,
  options: Pick<IntegratedGenerationOptions, "budget" | "signal"> = {},
): Promise<IntegratedValidationResult> {
  let run: IntegratedRun | undefined;
  try {
    if (!isGenerationContext(context))
      throw new Error("構築済みContextが必要です。");
    run = new IntegratedRun(context, options);
    await validateIntegratedUsingRun(run, plan);
    return {
      valid: true,
      status: "success",
      diagnostics: [],
      workUnits: run.budget.used,
    };
  } catch (e) {
    const stop =
      e instanceof IntegratedStop
        ? e
        : new IntegratedStop(
            "invalid-input",
            "GENERATION_INTEGRATED_PLAN_INVALID",
            e instanceof Error ? e.message : "統合Planが不正です。",
          );
    return {
      valid: false,
      status: stop.status,
      diagnostics: [integratedDiagnostic(stop.code, stop.message)],
      workUnits: run?.budget.used ?? 0,
    };
  }
}
