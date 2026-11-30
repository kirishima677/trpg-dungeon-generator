import { deepFreeze } from "../canonical";
import { GENERATION_STAGES } from "./types";
import type {
  GenerationPlans,
  StageExecutor,
  StageAdapterResult,
} from "./types";
import { GenerationCheckpoints } from "./checkpoints";
import {
  DEFAULT_PIPELINE_POLICY,
  nextAttempt,
  retryTarget,
  stageAllocation,
} from "./retry";
import type { PipelinePolicy } from "./retry";
import { executeGenerationStage } from "./stages";
import { IntegratedRun, IntegratedStop, integratedDiagnostic } from "./runtime";
export async function executePipeline(
  run: IntegratedRun,
  execute: StageExecutor = executeGenerationStage,
  policy: PipelinePolicy = DEFAULT_PIPELINE_POLICY,
): Promise<GenerationPlans> {
  policy = {
    ...policy,
    starts: {
      ...policy.starts,
      composition: Math.min(
        policy.starts.composition,
        run.context.settings.limits.maxGenerationAttempts,
      ),
    },
  };
  const checkpoints = new GenerationCheckpoints(run.report.recipeIdentity),
    seen = new Set<string>();
  let index = 0,
    invocations = 0;
  while (index < GENERATION_STAGES.length) {
    run.check();
    if (invocations++ >= policy.maxInvocations)
      throw new IntegratedStop(
        "budget-exceeded",
        "GENERATION_RETRY_LIMIT",
        "統合パイプラインの試行回数上限です。",
      );
    const stage = GENERATION_STAGES[index],
      inputIdentity = await checkpoints.inputIdentity(stage, (u) =>
        run.tick(u),
      ),
      attempt = run.attempts[stage],
      invocation = JSON.stringify([stage, inputIdentity, attempt]);
    if (seen.has(invocation))
      throw new IntegratedStop(
        "search-exhausted",
        "GENERATION_REPEATED_FAILURE",
        "同一入力・同一乱数試行の重複を抑制しました。",
      );
    seen.add(invocation);
    const limit = stageAllocation(
        stage,
        run.budget.limit,
        run.budget.remaining,
        attempt,
        policy,
      ),
      budget = run.view(limit),
      before = run.budget.used;
    if (limit === 0)
      throw new IntegratedStop(
        "budget-exceeded",
        "GENERATION_DOWNSTREAM_RESERVE",
        "下流生成・最終検証の予約予算を残すため、再試行を終了しました。",
      );
    run.notify(stage, "started");
    run.check();
    let result: StageAdapterResult;
    try {
      result = await execute(stage, run.context, checkpoints.plans(), {
        attemptIndex: attempt,
        budget,
        signal: run.options.signal,
      });
    } catch (e) {
      result = {
        status: "validation-failed",
        diagnostics: [
          integratedDiagnostic(
            "GENERATION_STAGE_EXCEPTION",
            e instanceof Error ? e.message : "工程内で例外が発生しました。",
          ),
        ],
        metrics: { workUnits: budget.used },
      };
    }
    if (run.options.signal?.aborted)
      result = {
        status: "cancelled",
        diagnostics: [
          integratedDiagnostic("GENERATION_CANCELLED", "生成を中断しました。"),
        ],
        metrics: { workUnits: budget.used },
      };
    const report = {
      stage,
      attemptPath: { ...run.attempts },
      inputIdentity,
      status: result.status,
      allocatedWorkUnits: limit,
      consumedWorkUnits: run.budget.used - before,
      diagnosticCodes: result.diagnostics.map((d) => d.code).slice(0, 100),
      reusedCheckpoints: GENERATION_STAGES.slice(0, index),
    };
    run.report.stages.push(report);
    if (result.status === "success") {
      const outputIdentity = await checkpoints.put(
        stage,
        inputIdentity,
        deepFreeze(result.plan),
        (u) => run.tick(u),
      );
      Object.assign(report, { outputIdentity });
      run.successfulStages = index + 1;
      for (const d of result.diagnostics) run.diagnostic(d);
      run.notify(stage, "succeeded");
      index++;
      continue;
    }
    run.notify(
      stage,
      result.status === "cancelled" ? "cancelled" : "failed",
      result.diagnostics[0]?.code,
    );
    if (result.status === "cancelled")
      throw new IntegratedStop(
        "cancelled",
        "GENERATION_CANCELLED",
        "生成を中断しました。",
      );
    if (run.budget.remaining === 0)
      throw new IntegratedStop(
        "budget-exceeded",
        "GENERATION_TOTAL_BUDGET_EXCEEDED",
        "全体処理予算を消費しました。",
      );
    const retry = retryTarget(stage, result, run.attempts, policy);
    if (!retry) {
      for (const d of result.diagnostics) run.diagnostic(d);
      const status =
        result.status === "proven-impossible" && stage !== "composition"
          ? "search-exhausted"
          : result.status;
      throw new IntegratedStop(
        status,
        "GENERATION_STAGE_FAILED",
        `${stage}: ${result.status}（この入力に対する工程結果）`,
      );
    }
    run.tick();
    const previousAttempt = { ...run.attempts },
      next = nextAttempt(run.attempts, retry.target),
      invalidated = checkpoints.invalidate(retry.target);
    run.report.retries.push({
      failedStage: stage,
      retryStage: retry.target,
      previousAttempt,
      nextAttempt: next,
      reasonCode: retry.reason,
      remainingWorkUnits: run.budget.remaining,
      invalidatedStages: invalidated,
    });
    index = GENERATION_STAGES.indexOf(retry.target);
    run.report.checkpointReuseCount += index;
    run.attempts = next;
    run.successfulStages = index;
    run.notify(retry.target, "retrying", retry.reason);
  }
  return checkpoints.plans() as GenerationPlans;
}
