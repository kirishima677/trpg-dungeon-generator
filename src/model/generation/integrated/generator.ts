import { isGenerationContext } from "../context";
import type { GenerationContext } from "../context";
import { isGenerationWorkBudget } from "../workBudget";
import { record } from "../profile";
import { deepFreeze } from "../canonical";
import { executePipeline } from "./pipeline";
import { assemblyReserve } from "./retry";
import { buildIntegratedPlan, validateIntegratedUsingRun } from "./validation";
import {
  IntegratedRun,
  IntegratedStop,
  generationIdentity,
  integratedDiagnostic,
  initialAttempts,
} from "./runtime";
import {
  INTEGRATED_GENERATION_VERSION,
  INTEGRATED_RETRY_VERSION,
  INTEGRATED_BUDGET_VERSION,
} from "./types";
import type {
  IntegratedGenerationOptions,
  IntegratedGenerationResult,
  GenerationReport,
} from "./types";
export function emptyGenerationReport(): GenerationReport {
  return {
    audience: "gm",
    generatorVersion: INTEGRATED_GENERATION_VERSION,
    retryVersion: INTEGRATED_RETRY_VERSION,
    budgetVersion: INTEGRATED_BUDGET_VERSION,
    recipeIdentity: "",
    status: "invalid-input",
    stages: [],
    retries: [],
    diagnostics: [],
    budget: {
      limit: 0,
      used: 0,
      remaining: 0,
      failedAttempts: 0,
      successfulAttempts: 0,
      control: 0,
    },
    checkpointReuseCount: 0,
    suppressedDiagnostics: 0,
    observerErrors: 0,
  };
}
export async function generateDungeon(
  context: GenerationContext,
  options: IntegratedGenerationOptions = {},
): Promise<IntegratedGenerationResult> {
  let run: IntegratedRun | undefined;
  try {
    if (!isGenerationContext(context))
      throw new Error("構築済みGeneration Contextが必要です。");
    const raw = record(options, ["budget", "signal", "onProgress"]);
    if (
      (raw.budget !== undefined && !isGenerationWorkBudget(raw.budget)) ||
      (raw.signal !== undefined &&
        (!raw.signal ||
          typeof (raw.signal as { aborted: unknown }).aborted !== "boolean")) ||
      (raw.onProgress !== undefined && typeof raw.onProgress !== "function")
    )
      throw new Error("統合生成の実行オプションが不正です。");
    run = new IntegratedRun(context, options);
    run.check();
    run.report.recipeIdentity = await generationIdentity(context.recipe, (u) =>
      run!.tick(u),
    );
    const plans = await executePipeline(run),
      plan = buildIntegratedPlan(
        context,
        run.report.recipeIdentity,
        plans,
        run.attempts,
      );
    const budget = run.view(
        Math.max(0, run.budget.remaining - assemblyReserve(run.budget.limit)),
      ),
      before = run.budget.used;
    run.notify("integrated-validation", "started");
    try {
      await validateIntegratedUsingRun(run, plan, budget);
    } catch (e) {
      run.report.stages.push({
        stage: "integrated-validation",
        attemptPath: { ...run.attempts },
        inputIdentity: run.report.recipeIdentity,
        status: e instanceof IntegratedStop ? e.status : "validation-failed",
        allocatedWorkUnits: budget.limit,
        consumedWorkUnits: run.budget.used - before,
        diagnosticCodes: [
          e instanceof IntegratedStop
            ? e.code
            : "GENERATION_INTEGRATED_PLAN_INVALID",
        ],
        reusedCheckpoints: [],
      });
      throw e;
    }
    run.report.stages.push({
      stage: "integrated-validation",
      attemptPath: { ...run.attempts },
      inputIdentity: run.report.recipeIdentity,
      status: "success",
      allocatedWorkUnits: budget.limit,
      consumedWorkUnits: run.budget.used - before,
      diagnosticCodes: [],
      reusedCheckpoints: [],
    });
    run.notify("integrated-validation", "succeeded");
    run.check();
    return deepFreeze({
      status: "success",
      plan,
      report: run.finish("success"),
    });
  } catch (e) {
    const stop =
      e instanceof IntegratedStop
        ? e
        : new IntegratedStop(
            run ? "validation-failed" : "invalid-input",
            run
              ? "GENERATION_INTEGRATED_PLAN_INVALID"
              : "GENERATION_INVALID_RECIPE",
            e instanceof Error ? e.message : "生成に失敗しました。",
          );
    if (run) {
      run.diagnostic(integratedDiagnostic(stop.code, stop.message), true);
      if (
        stop.status === "cancelled" &&
        run.report.stages.at(-1)?.status !== "cancelled"
      )
        run.notify(run.currentStage ?? "composition", "cancelled", stop.code);
      return { status: stop.status, report: run.finish(stop.status) };
    }
    const report = emptyGenerationReport();
    report.status = stop.status;
    report.diagnostics = [integratedDiagnostic(stop.code, stop.message)];
    return deepFreeze({ status: stop.status, report });
  }
}
export { initialAttempts };
