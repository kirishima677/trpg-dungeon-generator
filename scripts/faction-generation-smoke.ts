import assert from "node:assert/strict";
import { compositionFixture } from "../tests/fixtures/compositionFixture";
import {
  enableFactionInput,
  factionPipeline,
} from "../tests/fixtures/factionGenerationFixture";
import {
  generateFactionTerritories,
  validateFactionTerritoryPlan,
  renderFactionTerritorySvg,
  exportFactionDebugJson,
} from "../src/model/generation/factions";
import { buildGenerationContext } from "../src/model/generation/context";
import {
  buildRecipeExport,
  parseRecipeJson,
} from "../src/model/generation/recipe";
import { canonicalSerialize } from "../src/model/generation/canonical";
assert.equal(typeof globalThis.window, "undefined");
assert.equal(typeof globalThis.indexedDB, "undefined");
const input = compositionFixture(),
  p = input.profileSnapshot;
enableFactionInput(input, 2);
input.factions[0].name = "旧王国の残存騎士団";
input.factions[1].name = "城内の盗賊団";
p.scale.roomCount = { min: 5, max: 5 };
p.scale.maxMapWidthCells = 24;
p.scale.maxMapHeightCells = 24;
p.limits.maxTotalWorkUnits = 500000;
p.topology.additionalConnectionCount = { min: 2, max: 2 };
p.topology.connectionTypeWeights = { corridor: 1, door: 1, secret: 100 };
p.factions.allowContestedRooms = true;
p.factions.allowUnclaimedRooms = true;
const x = await factionPipeline(input, "faction-smoke-7");
assert.equal(x.stage, "complete", JSON.stringify(x));
if (x.stage !== "complete") throw Error();
const result = await generateFactionTerritories(
  x.context,
  x.composition,
  x.graph,
  x.placement,
  x.corridors,
);
assert.equal(result.status, "success", JSON.stringify(result));
if (result.status !== "success") throw Error();
const v = await validateFactionTerritoryPlan(
  x.context,
  x.composition,
  x.graph,
  x.placement,
  x.corridors,
  result.plan,
);
assert.equal(v.valid, true);
const exported = JSON.stringify(await buildRecipeExport(x.context.recipe));
input.factions = [];
input.pieces = [];
input.roomThemes = [];
const restored = await buildGenerationContext(await parseRecipeJson(exported));
assert.equal(restored.status, "ready");
if (restored.status !== "ready") throw Error();
const replay = await factionPipeline(
  structuredClone(restored.context.recipe.inputSnapshot),
  restored.context.recipe.seed,
);
assert.equal(replay.stage, "complete");
if (replay.stage !== "complete") throw Error();
for (const field of ["composition", "graph", "placement", "corridors"] as const)
  assert.equal(canonicalSerialize(x[field]), canonicalSerialize(replay[field]));
const f = await generateFactionTerritories(
  replay.context,
  replay.composition,
  replay.graph,
  replay.placement,
  replay.corridors,
);
assert.equal(f.status, "success");
if (f.status !== "success") throw Error();
assert.equal(canonicalSerialize(result.plan), canonicalSerialize(f.plan));
if (process.argv.includes("--svg"))
  process.stdout.write(
    renderFactionTerritorySvg(
      x.context,
      x.placement,
      x.corridors,
      result.plan,
      { view: "occupied" },
    ),
  );
else if (process.argv.includes("--json"))
  process.stdout.write(exportFactionDebugJson(result.plan));
else
  process.stdout.write(
    JSON.stringify({
      status: "success",
      restoredIdentically: true,
      statistics: result.plan.statistics,
      metrics: result.metrics,
      corridorStatistics: x.corridors.statistics,
      environment: { React: false, Zustand: false, IndexedDB: false },
    }),
  );
