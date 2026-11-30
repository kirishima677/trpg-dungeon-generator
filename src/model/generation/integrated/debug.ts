import { canonicalSerialize } from "../canonical";
import type { GenerationRecipe } from "../recipe";
import type { GenerationContext } from "../context";
import { markdownLiteral, renderScenarioDebugSvg } from "../scenario/render";
import type { IntegratedDungeonPlan, GenerationReport } from "./types";
export const exportIntegratedDebugJson = (
  recipe: GenerationRecipe,
  plan: IntegratedDungeonPlan,
  report: GenerationReport,
) =>
  canonicalSerialize({
    schemaVersion: "1.0.0",
    type: "integrated-dungeon-plan",
    audience: "gm",
    recipe,
    plan,
    report,
  });
export function renderPipelineTrace(report: GenerationReport): string {
  const lines = ["GM only: Integrated Generation Trace"];
  for (const s of report.stages) {
    lines.push(
      `${s.stage} ${canonicalSerialize(s.attemptPath)}: ${s.status} / ${s.consumedWorkUnits} work`,
    );
    const retry = report.retries.find(
      (r) =>
        r.failedStage === s.stage &&
        canonicalSerialize(r.previousAttempt) ===
          canonicalSerialize(s.attemptPath),
    );
    if (retry)
      lines.push(`Retry target: ${retry.retryStage} / ${retry.reasonCode}`);
  }
  return lines.join("\n") + "\n";
}
export function renderGenerationReportMarkdown(r: GenerationReport): string {
  return [
    "# 生成レポート（GM用）",
    "",
    `状態：${markdownLiteral(r.status)}`,
    `Recipe：${markdownLiteral(r.recipeIdentity)}`,
    `版：${r.generatorVersion} / ${r.retryVersion} / ${r.budgetVersion}`,
    `Work：${r.budget.used} / ${r.budget.limit}（残り ${r.budget.remaining}）`,
    `再試行：${r.retries.length} / Checkpoint再利用：${r.checkpointReuseCount}`,
    "",
    "| 工程 | 状態 | Work | 診断コード |",
    "|---|---|---:|---|",
    ...r.stages.map(
      (s) =>
        `| ${s.stage} | ${s.status} | ${s.consumedWorkUnits} | ${markdownLiteral(s.diagnosticCodes.join(", "))} |`,
    ),
    "",
    "過去の失敗試行は履歴です。最終Documentの不正を意味しません。予算消費率は完成率ではありません。",
    "",
  ].join("\n");
}
export const renderIntegratedDebugSvg = (
  context: GenerationContext,
  p: IntegratedDungeonPlan,
) =>
  renderScenarioDebugSvg(
    context,
    p.plans.placement,
    p.plans.routing,
    p.plans.faction,
    p.plans["encounter-entity"],
    p.plans.scenario,
  );
