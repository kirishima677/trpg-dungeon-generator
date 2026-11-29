import assert from "node:assert/strict";
import {
  ruinedCastleInput,
  undergroundRuinsInput,
  bareExplorationInput,
  completeScenarioPipeline,
} from "../tests/fixtures/scenarioFixture";
import {
  composeScenario,
  validateScenarioPlan,
  buildGmScenarioProjection,
  buildPlayerBriefingProjection,
  renderGmScenarioMarkdown,
  renderPlayerBriefingMarkdown,
  renderScenarioProgressionMermaid,
  renderScenarioDebugSvg,
  exportScenarioDebugJson,
} from "../src/model/generation/scenario";
import {
  buildRecipeExport,
  parseRecipeJson,
} from "../src/model/generation/recipe";
import { buildGenerationContext } from "../src/model/generation/context";
import { canonicalSerialize } from "../src/model/generation/canonical";
assert.equal(typeof globalThis.window, "undefined");
assert.equal(typeof globalThis.indexedDB, "undefined");
const sample = process.argv.includes("--ruins")
    ? "ruins"
    : process.argv.includes("--empty")
      ? "empty"
      : "castle",
  input = await (sample === "ruins"
    ? undergroundRuinsInput()
    : sample === "empty"
      ? bareExplorationInput()
      : ruinedCastleInput()),
  x = await completeScenarioPipeline(
    input,
    process.env.SCENARIO_SMOKE_SEED ??
      (sample === "castle" ? "castle-5" : `${sample}-0`),
  );
assert.equal(x.stage, "complete", JSON.stringify(x));
if (x.stage !== "complete") throw Error();
if (!process.env.SCENARIO_SMOKE_SEED && sample === "castle") {
  assert.ok(x.factions.statistics.contestedRoomCount > 0);
  assert.ok(x.corridors.connections.some((c) => c.type === "secret"));
}
if (!process.env.SCENARIO_SMOKE_SEED && sample === "ruins") {
  assert.equal(x.factions.factions.length, 0);
  assert.ok(x.contents.encounters.length < x.placement.rooms.length);
  assert.ok(x.corridors.connections.some((c) => c.type === "secret"));
}
const s = await composeScenario(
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
assert.equal(
  (
    await validateScenarioPlan(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
      x.factions,
      x.contents,
      s.plan,
    )
  ).valid,
  true,
);
const gm = buildGmScenarioProjection(x.context, s.plan, x.contents, x.factions),
  player = buildPlayerBriefingProjection(s.plan, x.contents),
  gmMarkdown = renderGmScenarioMarkdown(gm),
  playerMarkdown = renderPlayerBriefingMarkdown(player);
assert.doesNotMatch(
  playerMarkdown,
  /room-|entity-|objective-|clue-|faction-|騎士団|盗賊団|邪教団|秘密|宝物庫|地下牢/,
);
const saved = JSON.stringify(await buildRecipeExport(x.context.recipe));
input.roomThemes = [];
input.factions = [];
input.encounters = [];
input.contents = [];
const restored = await buildGenerationContext(await parseRecipeJson(saved));
assert.equal(restored.status, "ready");
if (restored.status !== "ready") throw Error();
const r = await completeScenarioPipeline(
  structuredClone(restored.context.recipe.inputSnapshot),
  restored.context.recipe.seed,
);
assert.equal(r.stage, "complete");
if (r.stage !== "complete") throw Error();
for (const key of [
  "composition",
  "graph",
  "placement",
  "corridors",
  "factions",
  "contents",
] as const)
  assert.equal(canonicalSerialize(x[key]), canonicalSerialize(r[key]));
const again = await composeScenario(
  r.context,
  r.composition,
  r.graph,
  r.placement,
  r.corridors,
  r.factions,
  r.contents,
);
assert.equal(again.status, "success");
if (again.status !== "success") throw Error();
assert.equal(canonicalSerialize(s.plan), canonicalSerialize(again.plan));
assert.equal(
  gmMarkdown,
  renderGmScenarioMarkdown(
    buildGmScenarioProjection(r.context, again.plan, r.contents, r.factions),
  ),
);
assert.equal(
  playerMarkdown,
  renderPlayerBriefingMarkdown(
    buildPlayerBriefingProjection(again.plan, r.contents),
  ),
);
if (process.argv.includes("--gm")) process.stdout.write(gmMarkdown);
else if (process.argv.includes("--player"))
  process.stdout.write(playerMarkdown);
else if (process.argv.includes("--mermaid"))
  process.stdout.write(renderScenarioProgressionMermaid(s.plan.progression));
else if (process.argv.includes("--svg"))
  process.stdout.write(
    renderScenarioDebugSvg(
      x.context,
      x.placement,
      x.corridors,
      x.factions,
      x.contents,
      s.plan,
    ),
  );
else if (process.argv.includes("--json"))
  process.stdout.write(exportScenarioDebugJson(s.plan));
else
  process.stdout.write(
    JSON.stringify({
      status: "success",
      restoredIdentically: true,
      template: s.plan.selectedTemplateId,
      statistics: s.plan.statistics,
      metrics: s.metrics,
      corridorStatistics: x.corridors.statistics,
      gmMarkdownBytes: Buffer.byteLength(gmMarkdown),
      playerMarkdownBytes: Buffer.byteLength(playerMarkdown),
      environment: { React: false, Zustand: false, IndexedDB: false },
    }),
  );
