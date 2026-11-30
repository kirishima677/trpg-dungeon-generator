import type { GenerationRecipe } from "../../model/generation/recipe";
import { buildGenerationContext } from "../../model/generation/context";
import type {
  GenerationInputReader,
  GenerationRequest,
} from "../../model/generation/request";
import { prepareGeneration } from "./prepareGeneration";
import { generateDungeon } from "../../model/generation/integrated";
import type {
  IntegratedDungeonPlan,
  GenerationReport,
  IntegratedGenerationOptions,
  GenerationStatus,
} from "../../model/generation/integrated";
import { emptyGenerationReport } from "../../model/generation/integrated/generator";
import { integratedDiagnostic } from "../../model/generation/integrated/runtime";
import { deepFreeze } from "../../model/generation/canonical";
import { createGenerationWorkBudget } from "../../model/generation/workBudget";
import { assertDungeonDocument } from "../../model/dungeonValidation";
import type { DungeonDocument } from "../../model/types";
import { assembleDungeonDocument } from "./assembly";
import { validateTransferredCandidate } from "./transferredCandidate";
import type {
  GeneratedIdMapping,
  GeneratedScenarioDocuments,
  GenerationIdFactory,
} from "./assembly";
export interface GeneratedDungeonCandidate {
  candidateId: string;
  recipe: GenerationRecipe;
  plan: IntegratedDungeonPlan;
  document: DungeonDocument;
  idMapping: GeneratedIdMapping;
  scenarioDocuments: GeneratedScenarioDocuments;
  report: GenerationReport;
}
export interface CandidateGenerationOptions
  extends Omit<IntegratedGenerationOptions, "budget"> {
  documentName?: string;
  idFactory?: GenerationIdFactory;
  clock?: () => string;
  /** UI performance measurements only; never included in deterministic plans/reports. */
  onTiming?: (
    phase: "context" | "generation" | "assembly",
    milliseconds: number,
  ) => void;
}
export type GeneratedCandidateResult =
  | { status: "success"; candidate: GeneratedDungeonCandidate }
  | { status: Exclude<GenerationStatus, "success">; report: GenerationReport };
export interface GeneratedDungeonRepository {
  createGenerated(
    document: DungeonDocument,
  ): Promise<"created" | "already-applied" | "conflict">;
}
export type ApplyGenerationResult =
  | { status: "saved" | "already-applied"; documentId: string }
  | {
      status: "save-failed" | "conflict" | "cancelled" | "invalid-candidate";
      code: string;
      message: string;
    };
const candidates = new WeakSet<object>(),
  repositories = new WeakMap<
    GeneratedDungeonRepository,
    WeakMap<GeneratedDungeonCandidate, Promise<ApplyGenerationResult>>
  >();
export const prepareDungeonGeneration = prepareGeneration;
/** Structured clones lose the local save capability. Rebuild it only after complete semantic validation. */
export async function restoreGeneratedDungeonCandidate(
  value: unknown,
  signal?: Pick<AbortSignal, "aborted">,
): Promise<GeneratedDungeonCandidate> {
  const candidate = await validateTransferredCandidate(value, signal);
  candidates.add(candidate);
  return candidate;
}
/** Naming is independent of the Recipe. The source capability remains immutable. */
export function nameGeneratedDungeonCandidate(
  candidate: GeneratedDungeonCandidate,
  name: string,
): GeneratedDungeonCandidate {
  if (!candidates.has(candidate))
    throw new Error("検証済みの生成候補が必要です。");
  if (!name.trim() || name.length > 200)
    throw new Error("保存名は1〜200文字で入力してください。");
  if (name === candidate.document.name) return candidate;
  const renamed = deepFreeze({
    ...candidate,
    document: assertDungeonDocument({ ...candidate.document, name }),
  });
  candidates.add(renamed);
  return renamed;
}
export async function generateDungeonCandidate(
  recipe: GenerationRecipe,
  options: CandidateGenerationOptions = {},
): Promise<GeneratedCandidateResult> {
  const measured = (
    phase: "context" | "generation" | "assembly",
    start: number,
  ) => {
    try {
      options.onTiming?.(phase, performance.now() - start);
    } catch {
      /* Measurement observers cannot change the generated result. */
    }
  };
  let phaseStart = performance.now();
  const prepared = await buildGenerationContext(recipe);
  measured("context", phaseStart);
  if (prepared.status !== "ready") {
    const report = emptyGenerationReport();
    report.diagnostics = prepared.diagnostics;
    return { status: "invalid-input", report: deepFreeze(report) };
  }
  const context = prepared.context,
    budget = createGenerationWorkBudget(
      context.settings.limits.maxTotalWorkUnits,
    );
  phaseStart = performance.now();
  const result = await generateDungeon(context, {
    budget,
    signal: options.signal,
    onProgress: options.onProgress,
  });
  measured("generation", phaseStart);
  if (result.status !== "success") return result;
  phaseStart = performance.now();
  const before = budget.used,
    assembled = await assembleDungeonDocument(context, result.plan, {
      documentName: options.documentName ?? "自動生成ダンジョン",
      budget,
      signal: options.signal,
      onProgress: options.onProgress,
      idFactory: options.idFactory,
      clock: options.clock,
    });
  measured("assembly", phaseStart);
  const report = structuredClone(result.report),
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
    attemptPath: { ...result.plan.selectedAttempts },
    inputIdentity: result.plan.recipeIdentity,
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
      attemptPath: { ...result.plan.selectedAttempts },
      inputIdentity: result.plan.recipeIdentity,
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
  if (assembled.status !== "success") {
    for (const d of assembled.diagnostics) {
      if (report.diagnostics.length >= 100) {
        report.diagnostics.pop();
        report.suppressedDiagnostics++;
      }
      report.diagnostics.push(d);
    }
    return {
      status: status as Exclude<GenerationStatus, "success">,
      report: deepFreeze(report),
    };
  }
  const candidate = deepFreeze({
    candidateId: assembled.document.id,
    recipe: context.recipe,
    plan: result.plan,
    document: assembled.document,
    idMapping: assembled.idMapping,
    scenarioDocuments: assembled.scenarioDocuments,
    report,
  });
  candidates.add(candidate);
  return { status: "success", candidate };
}
export async function applyGeneratedDungeon(
  candidate: GeneratedDungeonCandidate,
  repository: GeneratedDungeonRepository,
  options: { signal?: Pick<AbortSignal, "aborted"> } = {},
): Promise<ApplyGenerationResult> {
  if (!candidate || !candidates.has(candidate))
    return {
      status: "invalid-candidate",
      code: "GENERATION_CANDIDATE_INVALID",
      message: "この実行で検証済みの生成候補が必要です。",
    };
  if (options.signal?.aborted)
    return {
      status: "cancelled",
      code: "GENERATION_APPLY_CANCELLED",
      message: "保存開始前に中断しました。",
    };
  let applications = repositories.get(repository);
  if (!applications) {
    applications = new WeakMap();
    repositories.set(repository, applications);
  }
  const pending = applications.get(candidate);
  if (pending) return pending;
  const operation = (async (): Promise<ApplyGenerationResult> => {
    try {
      const document = assertDungeonDocument(candidate.document);
      if (options.signal?.aborted)
        return {
          status: "cancelled",
          code: "GENERATION_APPLY_CANCELLED",
          message: "保存開始前に中断しました。",
        };
      // Repository's create-only transaction is the commit boundary. A later cancellation must not misreport a committed save.
      const saved = await repository.createGenerated(document);
      if (saved === "conflict")
        return {
          status: "conflict",
          code: "GENERATION_REVISION_CONFLICT",
          message: "同じIDに別の保存データがあります。上書きしませんでした。",
        };
      return {
        status: saved === "created" ? "saved" : "already-applied",
        documentId: document.id,
      };
    } catch (e) {
      return {
        status: "save-failed",
        code: "GENERATION_REPOSITORY_SAVE_FAILED",
        message:
          e instanceof Error ? e.message : "生成候補を保存できませんでした。",
      };
    }
  })();
  applications.set(candidate, operation);
  const result = await operation;
  if (result.status !== "saved" && result.status !== "already-applied")
    applications.delete(candidate);
  return result;
}
export function createDungeonGenerationService(dependencies: {
  reader: GenerationInputReader;
  repository: GeneratedDungeonRepository;
  idFactory?: GenerationIdFactory;
  clock?: () => string;
}) {
  return {
    prepare: (request: GenerationRequest) =>
      prepareGeneration(request, dependencies.reader),
    generate: (
      recipe: GenerationRecipe,
      options: CandidateGenerationOptions = {},
    ) =>
      generateDungeonCandidate(recipe, {
        idFactory: dependencies.idFactory,
        clock: dependencies.clock,
        ...options,
      }),
    apply: (
      candidate: GeneratedDungeonCandidate,
      options: { signal?: Pick<AbortSignal, "aborted"> } = {},
    ) => applyGeneratedDungeon(candidate, dependencies.repository, options),
  };
}
export { integratedDiagnostic };
