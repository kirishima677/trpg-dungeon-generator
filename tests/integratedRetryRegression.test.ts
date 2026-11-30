import { test } from "node:test";
import assert from "node:assert/strict";
import { sampleCompositionFixture } from "./fixtures/compositionFixture";
import { enableFactionInput } from "./fixtures/factionGenerationFixture";
import { enableEncounterInput } from "./fixtures/encounterGenerationFixture";
import { integratedContext } from "./fixtures/integratedGenerationFixture";
import { generateDungeonCandidate } from "../src/application/generation";
import { canonicalSerialize } from "../src/model/generation/canonical";
test("real routing failure recovers with Placement 1 while Composition/Graph checkpoints are retained, then replays the exact successful path", async () => {
  const input = sampleCompositionFixture();
  enableFactionInput(input, 2);
  enableEncounterInput(input);
  input.profileSnapshot.scale.maxMapWidthCells = 64;
  input.profileSnapshot.scale.maxMapHeightCells = 64;
  input.profileSnapshot.limits.maxTotalWorkUnits = 500000;
  const c = await integratedContext(input, "placement-corpus-19"),
    a = await generateDungeonCandidate(c.recipe),
    b = await generateDungeonCandidate(c.recipe);
  assert.equal(a.status, "success", JSON.stringify(a));
  assert.equal(b.status, "success", JSON.stringify(b));
  if (a.status !== "success" || b.status !== "success") return;
  const report = a.candidate.report;
  assert.deepEqual(
    report.retries.map((r) => r.retryStage),
    ["routing", "placement"],
  );
  assert.equal(
    report.stages.filter((s) => s.stage === "composition").length,
    1,
  );
  assert.equal(report.stages.filter((s) => s.stage === "graph").length, 1);
  assert.equal(report.stages.filter((s) => s.stage === "placement").length, 2);
  assert.equal(a.candidate.plan.selectedAttempts.placement, 1);
  assert.equal(a.candidate.plan.selectedAttempts.routing, 0);
  assert.ok(report.retries[1].invalidatedStages.includes("scenario"));
  assert.ok(report.budget.used <= 500000);
  assert.equal(
    canonicalSerialize(a.candidate.plan),
    canonicalSerialize(b.candidate.plan),
  );
  assert.deepEqual(a.candidate.report, b.candidate.report);
  assert.deepEqual(
    a.candidate.scenarioDocuments,
    b.candidate.scenarioDocuments,
  );
});
