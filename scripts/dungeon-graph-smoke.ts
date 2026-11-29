import assert from "node:assert/strict";
import { settingsOf } from "../src/model/generation/profile";
import {
  generateDungeonGraph,
  validateDungeonGraphPlan,
  exportDungeonGraphDot,
  renderDungeonGraphSvg,
} from "../src/model/generation/graph";
import { prepareGeneration } from "../src/application/generation/prepareGeneration";
import {
  createGenerationRecipe,
  buildRecipeExport,
  parseRecipeJson,
} from "../src/model/generation/recipe";
import { buildGenerationContext } from "../src/model/generation/context";
import {
  generateRoomComposition,
  validateRoomCompositionPlan,
} from "../src/model/generation/composition";
import { canonicalSerialize } from "../src/model/generation/canonical";
import { sampleCompositionFixture } from "../tests/fixtures/compositionFixture";

assert.equal(typeof globalThis.window, "undefined");
assert.equal(typeof globalThis.indexedDB, "undefined");
const input = sampleCompositionFixture();
input.profileSnapshot.topology.additionalConnectionCount = { min: 2, max: 2 };
input.profileSnapshot.topology.connectionTypeWeights = {
  corridor: 1,
  door: 1,
  secret: 100,
};
input.effectiveSettings = settingsOf(input.profileSnapshot);
const ready = await prepareGeneration(
  {
    generationProfileId: input.profileSnapshot.id,
    dungeonThemeId: input.dungeonThemeSnapshot!.id,
    seed: "dungeon-graph-smoke",
  },
  {
    read: async () => ({
      profile: input.profileSnapshot,
      dungeonTheme: input.dungeonThemeSnapshot,
      pieces: input.pieces,
      contents: input.contents,
      roomThemes: input.roomThemes,
      factions: input.factions,
      encounters: input.encounters,
    }),
  },
);
assert.equal(ready.status, "ready");
if (ready.status !== "ready") throw new Error(JSON.stringify(ready));
const first = await generateRoomComposition(ready.context);
assert.equal(first.status, "success");
if (first.status !== "success") throw new Error(JSON.stringify(first));
assert.equal(
  validateRoomCompositionPlan(ready.context, first.plan).valid,
  true,
);
const graph = await generateDungeonGraph(ready.context, first.plan);
assert.equal(graph.status, "success");
if (graph.status !== "success") throw Error(JSON.stringify(graph));
assert.equal(
  (await validateDungeonGraphPlan(ready.context, first.plan, graph.plan)).valid,
  true,
);
const exported = JSON.stringify(await buildRecipeExport(ready.context.recipe));
// Source edits cannot affect the prepared Context or the standalone Recipe.
input.roomThemes = [];
input.pieces = [];
input.contents = [];
const restored = await buildGenerationContext(await parseRecipeJson(exported));
assert.equal(restored.status, "ready");
if (restored.status !== "ready") throw new Error(JSON.stringify(restored));
const repeated = await generateRoomComposition(restored.context);
assert.equal(repeated.status, "success");
if (repeated.status !== "success") throw new Error(JSON.stringify(repeated));
assert.equal(canonicalSerialize(first.plan), canonicalSerialize(repeated.plan));
const graphReplay = await generateDungeonGraph(restored.context, repeated.plan);
assert.equal(graphReplay.status, "success");
if (graphReplay.status !== "success") throw Error(JSON.stringify(graphReplay));
assert.equal(
  canonicalSerialize(graph.plan),
  canonicalSerialize(graphReplay.plan),
);
// Constructing Recipe input is also exposed independently of the Application.
assert.equal(
  (
    await createGenerationRecipe(
      ready.context.recipe.inputSnapshot,
      ready.context.recipe.seed,
    )
  ).inputFingerprint.value,
  first.plan.inputFingerprint.value,
);
if (process.argv.includes("--dot"))
  process.stdout.write(exportDungeonGraphDot(ready.context, graph.plan) + "\n");
else if (process.argv.includes("--svg"))
  process.stdout.write(renderDungeonGraphSvg(ready.context, graph.plan) + "\n");
else
  process.stdout.write(
    JSON.stringify(
      process.argv.includes("--json")
        ? {
            schemaVersion: "1.0.0",
            type: "dungeon-graph-debug-gm-only",
            composition: first.plan,
            graph: graph.plan,
          }
        : {
            status: graph.status,
            version: graph.plan.graphVersion,
            statistics: graph.plan.statistics,
            metrics: graph.metrics,
            restoredIdentically: true,
            environment: { React: false, Zustand: false, IndexedDB: false },
          },
      null,
      2,
    ) + "\n",
  );
