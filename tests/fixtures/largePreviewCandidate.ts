import assert from "node:assert/strict";
import { emptyScenarioFixture } from "./scenarioFixture";
import { composeScenario } from "../../src/model/generation/scenario";
import { buildIntegratedPlan } from "../../src/model/generation/integrated/validation";
import {
  generationIdentity,
  initialAttempts,
} from "../../src/model/generation/integrated/runtime";
import { assembleDungeonDocument } from "../../src/application/generation/assembly";
import { emptyGenerationReport } from "../../src/model/generation/integrated/generator";
import type { GeneratedDungeonCandidate } from "../../src/application/generation/generationService";
/** Validated line-layout fixture isolates renderer capacity from upstream placement/routing search success. */
export async function largePreviewCandidate(
  count: number,
): Promise<GeneratedDungeonCandidate> {
  const x = await emptyScenarioFixture(count, `preview-${count}`),
    s = await composeScenario(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
      x.factions,
      x.contents,
    );
  assert.equal(s.status, "success", JSON.stringify(s));
  if (s.status !== "success") throw Error();
  const plan = buildIntegratedPlan(
    x.context,
    await generationIdentity(x.context.recipe),
    {
      composition: x.composition,
      graph: x.graph,
      placement: x.placement,
      routing: x.corridors,
      faction: x.factions,
      "encounter-entity": x.contents,
      scenario: s.plan,
    },
    initialAttempts(),
  );
  const a = await assembleDungeonDocument(x.context, plan, {
    documentName: `Preview ${count}`,
    idFactory: (kind, key) =>
      `${count}-${kind}-${Buffer.from(key).toString("hex").slice(0, 90)}`,
  });
  assert.equal(a.status, "success", JSON.stringify(a));
  if (a.status !== "success") throw Error();
  const report = emptyGenerationReport();
  report.status = "success";
  report.recipeIdentity = plan.recipeIdentity;
  // Fixture report explicitly covers assembly only; it is never used as a generated save capability.
  return {
    candidateId: a.document.id,
    recipe: x.context.recipe,
    plan,
    document: a.document,
    idMapping: a.idMapping,
    scenarioDocuments: a.scenarioDocuments,
    report,
  };
}
