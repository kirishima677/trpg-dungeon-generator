import type { GeneratedDungeonCandidate } from "./generationService";
import {
  canonicalSerialize,
  deepFreeze,
} from "../../model/generation/canonical";
import { buildGenerationContext } from "../../model/generation/context";
import { validateIntegratedDungeonPlan } from "../../model/generation/integrated";
import { assertDungeonDocument } from "../../model/dungeonValidation";
import { compareDocumentWithPlan } from "./assembly";
import { generatedScenarioDocuments } from "./assembly/document";
import { assertGenerationReport } from "./transferValidation";

export async function validateTransferredCandidate(
  value: unknown,
  signal?: Pick<AbortSignal, "aborted">,
): Promise<GeneratedDungeonCandidate> {
  // Also rejects cycles, prototypes, accessors, excessive depth/size and non-JSON values.
  const candidate = JSON.parse(
    canonicalSerialize(value),
  ) as GeneratedDungeonCandidate;
  const check = () => {
    if (signal?.aborted) throw new Error("候補の検証を中断しました。");
  };
  check();
  if (
    Object.keys(candidate).sort().join() !==
    "candidateId,document,idMapping,plan,recipe,report,scenarioDocuments"
  )
    throw new Error("生成候補の形式が不正です。");
  const prepared = await buildGenerationContext(candidate.recipe);
  check();
  if (prepared.status !== "ready")
    throw new Error("生成候補のRecipeを復元できません。");
  const validation = await validateIntegratedDungeonPlan(
    prepared.context,
    candidate.plan,
    { signal },
  );
  check();
  if (!validation.valid)
    throw new Error(validation.diagnostics.map((d) => d.message).join("\n"));
  const document = assertDungeonDocument(candidate.document);
  if (
    candidate.candidateId !== document.id ||
    candidate.idMapping.document !== document.id
  )
    throw new Error("生成候補のIDが一致しません。");
  const comparison = compareDocumentWithPlan(
    prepared.context,
    document,
    candidate.plan,
    candidate.idMapping,
    check,
  );
  if (!comparison.equal) throw new Error(comparison.diagnostics.join("\n"));
  if (
    canonicalSerialize(candidate.scenarioDocuments) !==
    canonicalSerialize(
      generatedScenarioDocuments(prepared.context, candidate.plan),
    )
  )
    throw new Error("シナリオ本文が一致しません。");
  assertGenerationReport(candidate.report);
  if (
    candidate.report.status !== "success" ||
    candidate.report.recipeIdentity !== candidate.plan.recipeIdentity ||
    candidate.report.budget.limit !==
      prepared.context.settings.limits.maxTotalWorkUnits
  )
    throw new Error("生成レポートが候補と一致しません。");
  const final = candidate.report.stages.at(-1);
  if (
    !final ||
    final.stage !== "document-validation" ||
    final.status !== "success" ||
    canonicalSerialize(final.attemptPath) !==
      canonicalSerialize(candidate.plan.selectedAttempts)
  )
    throw new Error("Document検証の成功記録が候補と一致しません。");
  check();
  return deepFreeze({
    ...candidate,
    document,
    recipe: prepared.context.recipe,
  });
}
