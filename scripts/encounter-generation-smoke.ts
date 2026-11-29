import assert from "node:assert/strict";
import { compositionFixture } from "../tests/fixtures/compositionFixture";
import {
  enableFactionInput,
  factionPipeline,
} from "../tests/fixtures/factionGenerationFixture";
import {
  enableEncounterInput,
  generationEntry,
  generationRole,
} from "../tests/fixtures/encounterGenerationFixture";
import { generateFactionTerritories } from "../src/model/generation/factions";
import {
  generateEncountersAndEntities,
  validateEncounterEntityPlan,
  exportEncounterEntityDebugJson,
  renderEncounterEntitySvg,
  renderEncounterRoomReport,
} from "../src/model/generation/encounters";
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
enableEncounterInput(input);
input.factions[0].name = "残存騎士団";
input.factions[1].name = "盗賊団";
input.encounters[0].name = "守備隊の巡回";
input.encounters[0].factionRoles = [generationRole("controller")];
input.encounters[0].entries = [
  { ...generationEntry(), factionRoleId: "controller" },
  generationEntry("alarm", "event", false),
];
p.scale.roomCount = { min: 5, max: 5 };
p.scale.maxMapWidthCells = 24;
p.scale.maxMapHeightCells = 24;
p.limits.maxTotalWorkUnits = 500000;
p.topology.additionalConnectionCount = { min: 2, max: 2 };
p.topology.connectionTypeWeights = { corridor: 1, door: 1, secret: 100 };
p.contents.generateOptionalContents = true;
for (const kind of Object.keys(
  p.contents.optionalContentsByKind,
) as (keyof typeof p.contents.optionalContentsByKind)[])
  p.contents.optionalContentsByKind[kind].enabled = kind === "treasure";
p.contents.optionalContentsByKind.treasure.chancePerRoom = 1;
for (const t of input.roomThemes)
  t.requiredContents = [
    {
      id: "required-object",
      contentId: "content-object",
      expectedKind: "object",
      quantity: 1,
      customName: "寝台",
      publicDescription: "",
      gmNotes: "",
      visibility: "gm-only",
    },
  ];
const x = await factionPipeline(
  input,
  process.env.ENCOUNTER_SMOKE_SEED ?? "encounter-smoke-0",
);
assert.equal(x.stage, "complete", JSON.stringify(x));
if (x.stage !== "complete") throw Error();
const f = await generateFactionTerritories(
  x.context,
  x.composition,
  x.graph,
  x.placement,
  x.corridors,
);
assert.equal(f.status, "success");
if (f.status !== "success") throw Error();
const r = await generateEncountersAndEntities(
  x.context,
  x.composition,
  x.graph,
  x.placement,
  x.corridors,
  f.plan,
);
assert.equal(r.status, "success", JSON.stringify(r));
if (r.status !== "success") throw Error();
assert.equal(
  (
    await validateEncounterEntityPlan(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
      f.plan,
      r.plan,
    )
  ).valid,
  true,
);
const exported = JSON.stringify(await buildRecipeExport(x.context.recipe));
input.contents = [];
input.encounters = [];
input.factions = [];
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
const fr = await generateFactionTerritories(
  replay.context,
  replay.composition,
  replay.graph,
  replay.placement,
  replay.corridors,
);
assert.equal(fr.status, "success");
if (fr.status !== "success") throw Error();
assert.equal(canonicalSerialize(f.plan), canonicalSerialize(fr.plan));
const rr = await generateEncountersAndEntities(
  replay.context,
  replay.composition,
  replay.graph,
  replay.placement,
  replay.corridors,
  fr.plan,
);
assert.equal(rr.status, "success");
if (rr.status !== "success") throw Error();
assert.equal(canonicalSerialize(r.plan), canonicalSerialize(rr.plan));
if (process.argv.includes("--svg"))
  process.stdout.write(
    renderEncounterEntitySvg(
      x.context,
      x.placement,
      x.corridors,
      f.plan,
      r.plan,
    ),
  );
else if (process.argv.includes("--json"))
  process.stdout.write(exportEncounterEntityDebugJson(r.plan));
else if (process.argv.includes("--report"))
  process.stdout.write(renderEncounterRoomReport(x.context, r.plan));
else
  process.stdout.write(
    JSON.stringify({
      status: "success",
      restoredIdentically: true,
      statistics: r.plan.statistics,
      metrics: r.metrics,
      corridorStatistics: x.corridors.statistics,
      environment: { React: false, Zustand: false, IndexedDB: false },
    }),
  );
