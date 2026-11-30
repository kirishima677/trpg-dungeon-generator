import assert from "node:assert/strict";
import {
  bareExplorationInput,
  ruinedCastleInput,
} from "../tests/fixtures/scenarioFixture";
import {
  integratedContext,
  integratedTime,
  integratedRuinsInput,
} from "../tests/fixtures/integratedGenerationFixture";
import { generateDungeonCandidate } from "../src/application/generation";
import {
  buildRecipeExport,
  parseRecipeJson,
} from "../src/model/generation/recipe";
import { canonicalSerialize } from "../src/model/generation/canonical";
import {
  buildExportEnvelope,
  parseDungeonJson,
} from "../src/utils/exportImport";
import { compareDocumentWithPlan } from "../src/application/generation/assembly";
import {
  exportIntegratedDebugJson,
  renderPipelineTrace,
  renderGenerationReportMarkdown,
  renderIntegratedDebugSvg,
} from "../src/model/generation/integrated";
assert.equal(typeof globalThis.window, "undefined");
assert.equal(typeof globalThis.indexedDB, "undefined");
const sample = process.argv.includes("--ruins")
  ? "ruins"
  : process.argv.includes("--empty")
    ? "empty"
    : "castle";
const input = await (sample === "castle"
  ? ruinedCastleInput()
  : sample === "ruins"
    ? integratedRuinsInput()
    : bareExplorationInput());
const context = await integratedContext(
    input,
    sample === "castle" ? "castle-5" : `${sample}-0`,
  ),
  r = await generateDungeonCandidate(context.recipe, {
    documentName: sample,
    clock: () => integratedTime,
    idFactory: (kind, key) =>
      `sample-${kind}-${Buffer.from(key).toString("hex").slice(0, 85)}`,
  });
assert.equal(r.status, "success", JSON.stringify(r));
if (r.status !== "success") throw Error();
const c = r.candidate;
const envelope = buildExportEnvelope(c.document);
envelope.exportedAt = integratedTime;
const loaded = parseDungeonJson(JSON.stringify(envelope)).dungeon;
assert.equal(
  compareDocumentWithPlan(context, loaded, c.plan, c.idMapping).equal,
  true,
);
const recipeExport = await buildRecipeExport(c.recipe),
  saved = JSON.stringify(recipeExport);
input.pieces = [];
input.roomThemes = [];
input.contents = [];
input.factions = [];
input.encounters = [];
const replay = await generateDungeonCandidate(await parseRecipeJson(saved), {
  documentName: sample,
  clock: () => "2027-01-01T00:00:00.000Z",
});
assert.equal(replay.status, "success");
if (replay.status !== "success") throw Error();
assert.equal(
  canonicalSerialize(replay.candidate.plan),
  canonicalSerialize(c.plan),
);
assert.deepEqual(replay.candidate.report, c.report);
assert.deepEqual(replay.candidate.scenarioDocuments, c.scenarioDocuments);
if (process.argv.includes("--document"))
  process.stdout.write(JSON.stringify(envelope, null, 2) + "\n");
else if (process.argv.includes("--recipe"))
  process.stdout.write(JSON.stringify(recipeExport, null, 2) + "\n");
else if (process.argv.includes("--plan"))
  process.stdout.write(
    exportIntegratedDebugJson(c.recipe, c.plan, c.report) + "\n",
  );
else if (process.argv.includes("--trace"))
  process.stdout.write(renderPipelineTrace(c.report));
else if (process.argv.includes("--report"))
  process.stdout.write(renderGenerationReportMarkdown(c.report));
else if (process.argv.includes("--svg"))
  process.stdout.write(renderIntegratedDebugSvg(context, c.plan));
else if (process.argv.includes("--gm"))
  process.stdout.write(c.scenarioDocuments.gmMarkdown);
else if (process.argv.includes("--player"))
  process.stdout.write(c.scenarioDocuments.playerMarkdown);
else
  process.stdout.write(
    JSON.stringify({
      status: r.status,
      recipeReplay: true,
      documentRoundTrip: true,
      sample,
      statistics: c.plan.statistics,
      attempts: c.plan.selectedAttempts,
      budget: c.report.budget,
      stages: c.report.stages.length,
      retries: c.report.retries.length,
      environment: { React: false, Zustand: false, IndexedDB: false },
    }) + "\n",
  );
