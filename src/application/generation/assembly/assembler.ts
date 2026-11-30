import { v4 as uuid } from "uuid";
import type { GenerationContext } from "../../../model/generation/context";
import { isGenerationContext } from "../../../model/generation/context";
import type {
  IntegratedDungeonPlan,
  GenerationProgressEvent,
} from "../../../model/generation/integrated";
import { validateIntegratedDungeonPlan } from "../../../model/generation/integrated";
import { isVerifiedIntegratedPlan } from "../../../model/generation/integrated/validation";
import {
  createGenerationWorkBudget,
  isGenerationWorkBudget,
} from "../../../model/generation/workBudget";
import {
  IntegratedStop,
  integratedDiagnostic,
} from "../../../model/generation/integrated/runtime";
import { assertDungeonDocument } from "../../../model/dungeonValidation";
import { themeText } from "../../../model/dungeonTheme";
import { buildGeneratedIdMapping } from "./idMapping";
import { assembleDocumentDraft } from "./document";
import { compareDocumentWithPlan } from "./validation";
import type { DocumentAssemblyOptions, DocumentAssemblyResult } from "./types";
export async function assembleDungeonDocument(
  context: GenerationContext,
  plan: IntegratedDungeonPlan,
  options: DocumentAssemblyOptions,
): Promise<DocumentAssemblyResult> {
  let used = 0,
    phase: "document-assembly" | "document-validation" = "document-assembly";
  const phaseWork = { assembly: 0, validation: 0 };
  try {
    if (!isGenerationContext(context))
      throw new Error("構築済みContextが必要です。");
    if (options.budget !== undefined && !isGenerationWorkBudget(options.budget))
      throw new Error("共有予算が不正です。");
    const budget =
        options.budget ??
        createGenerationWorkBudget(context.settings.limits.maxTotalWorkUnits),
      before = budget.used;
    const check = () => {
      if (options.signal?.aborted)
        throw new IntegratedStop(
          "cancelled",
          "GENERATION_CANCELLED",
          "Document構築を中断しました。",
        );
    };
    const tick = (units = 1) => {
      check();
      if (!budget.consume(units))
        throw new IntegratedStop(
          "budget-exceeded",
          "GENERATION_ASSEMBLY_BUDGET_EXCEEDED",
          "Document構築・検証用の予算に達しました。",
        );
      used = budget.used - before;
      phaseWork[phase === "document-assembly" ? "assembly" : "validation"] +=
        units;
    };
    const notify = (
      stage: "document-assembly" | "document-validation",
      phase: GenerationProgressEvent["phase"],
    ) => {
      try {
        options.onProgress?.(
          Object.freeze({
            stage,
            phase,
            attemptPath: Object.freeze({ ...plan.selectedAttempts }),
            workUnits: budget.used,
            totalWorkBudget: budget.limit,
            successfulStages: 7,
          }),
        );
      } catch {
        /* Observers do not decide correctness. */
      }
    };
    check();
    if (!isVerifiedIntegratedPlan(context, plan)) {
      const valid = await validateIntegratedDungeonPlan(context, plan, {
        budget,
        signal: options.signal,
      });
      used = budget.used - before;
      phaseWork.assembly = used;
      if (!valid.valid)
        return {
          status:
            valid.status === "budget-exceeded"
              ? "budget-exceeded"
              : valid.status === "cancelled"
                ? "cancelled"
                : "invalid-plan",
          diagnostics: valid.diagnostics,
          workUnits: used,
          phaseWork,
          failedStage: "document-assembly",
        };
    }
    notify("document-assembly", "started");
    check();
    const name = themeText(options.documentName, "ダンジョン名", 200, true),
      time = (options.clock ?? (() => new Date().toISOString()))();
    if (
      typeof time !== "string" ||
      !Number.isFinite(Date.parse(time)) ||
      new Date(time).toISOString() !== time
    )
      throw new Error("Clockは正規化されたISO日時を返す必要があります。");
    const idMapping = buildGeneratedIdMapping(
      context,
      plan,
      options.idFactory ?? (() => uuid()),
    );
    tick(
      1 +
        Object.values(idMapping).reduce(
          (n, v) => n + (typeof v === "string" ? 1 : Object.keys(v).length),
          0,
        ),
    );
    const draft = assembleDocumentDraft(
      context,
      plan,
      idMapping,
      name,
      time,
      tick,
    );
    check();
    notify("document-assembly", "succeeded");
    phase = "document-validation";
    notify("document-validation", "started");
    check();
    const document = assertDungeonDocument(draft.document),
      comparison = compareDocumentWithPlan(
        context,
        document,
        plan,
        idMapping,
        tick,
      );
    check();
    if (!comparison.equal)
      throw new IntegratedStop(
        "validation-failed",
        "GENERATION_DOCUMENT_SEMANTIC_MISMATCH",
        comparison.diagnostics.join(" "),
      );
    notify("document-validation", "succeeded");
    check();
    return {
      status: "success",
      document,
      idMapping,
      scenarioDocuments: draft.scenarioDocuments,
      workUnits: budget.used - before,
      phaseWork,
    };
  } catch (e) {
    const stop =
      e instanceof IntegratedStop
        ? e
        : new IntegratedStop(
            "validation-failed",
            "GENERATION_DOCUMENT_ASSEMBLY_FAILED",
            e instanceof Error ? e.message : "Document構築に失敗しました。",
          );
    return {
      status:
        stop.status === "cancelled"
          ? "cancelled"
          : stop.status === "budget-exceeded"
            ? "budget-exceeded"
            : "assembly-failed",
      diagnostics: [integratedDiagnostic(stop.code, stop.message)],
      workUnits: used,
      phaseWork,
      failedStage: phase,
    };
  }
}
