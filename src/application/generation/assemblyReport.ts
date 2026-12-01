import type { GenerationReport, GenerationStatus, IntegratedDungeonPlan } from '../../model/generation/integrated';
import type { GenerationWorkBudget } from '../../model/generation/workBudget';
import type { DocumentAssemblyResult } from './assembly';

/** Reads completed phase results and owns the report clone; never consumes budget or persists. */
export function buildAssemblyReport(
  sourceReport: Readonly<GenerationReport>,
  plan: Readonly<Pick<IntegratedDungeonPlan, 'selectedAttempts' | 'recipeIdentity'>>,
  assembled: DocumentAssemblyResult,
  budget: Pick<GenerationWorkBudget, 'limit' | 'used' | 'remaining'>,
  before: number,
): { report: GenerationReport; status: GenerationStatus } {
  const report: GenerationReport = structuredClone(sourceReport),
    status: GenerationStatus =
      assembled.status === "success"
        ? "success"
        : assembled.status === "cancelled"
          ? "cancelled"
          : assembled.status === "budget-exceeded"
            ? "budget-exceeded"
            : "validation-failed";
  report.status = status;
  const assemblyStatus =
    assembled.status === "success" ||
    assembled.failedStage === "document-validation"
      ? "success"
      : status;
  report.stages.push({
    stage: "document-assembly",
    attemptPath: { ...plan.selectedAttempts },
    inputIdentity: plan.recipeIdentity,
    status: assemblyStatus,
    allocatedWorkUnits: budget.limit - before,
    consumedWorkUnits: assembled.phaseWork.assembly,
    diagnosticCodes:
      assemblyStatus === "success"
        ? []
        : assembled.status === "success"
          ? []
          : assembled.diagnostics.map((d) => d.code),
    reusedCheckpoints: [],
  });
  if (
    assembled.status === "success" ||
    assembled.failedStage === "document-validation"
  )
    report.stages.push({
      stage: "document-validation",
      attemptPath: { ...plan.selectedAttempts },
      inputIdentity: plan.recipeIdentity,
      status,
      allocatedWorkUnits: budget.limit - before - assembled.phaseWork.assembly,
      consumedWorkUnits: assembled.phaseWork.validation,
      diagnosticCodes:
        assembled.status === "success"
          ? []
          : assembled.diagnostics.map((d) => d.code),
      reusedCheckpoints: [],
    });
  report.budget = {
    ...report.budget,
    used: budget.used,
    remaining: budget.remaining,
    successfulAttempts:
      report.budget.successfulAttempts +
      (assemblyStatus === "success" ? assembled.phaseWork.assembly : 0) +
      (status === "success" ? assembled.phaseWork.validation : 0),
    failedAttempts:
      report.budget.failedAttempts +
      (assemblyStatus !== "success" ? assembled.phaseWork.assembly : 0) +
      (status !== "success" ? assembled.phaseWork.validation : 0),
  };
  return { report, status };
}
