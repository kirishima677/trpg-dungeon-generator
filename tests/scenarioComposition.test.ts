import { test } from "node:test";
import assert from "node:assert/strict";
import {
  scenarioFixture,
  emptyScenarioFixture,
} from "./fixtures/scenarioFixture";
import {
  composeScenario,
  validateScenarioPlan,
  buildPlayerBriefingProjection,
  buildGmScenarioProjection,
  renderPlayerBriefingMarkdown,
  renderGmScenarioMarkdown,
} from "../src/model/generation/scenario";
import type {
  ScenarioPlan,
  ScenarioCompositionOptions,
} from "../src/model/generation/scenario";
import { canonicalSerialize } from "../src/model/generation/canonical";
import { createGenerationWorkBudget } from "../src/model/generation/workBudget";
import { buildGenerationContext } from "../src/model/generation/context";
import {
  buildRecipeExport,
  parseRecipeJson,
} from "../src/model/generation/recipe";
type Fixture = Awaited<ReturnType<typeof scenarioFixture>>;
const run = (x: Fixture, options: ScenarioCompositionOptions = {}) =>
  composeScenario(
    x.context,
    x.composition,
    x.graph,
    x.placement,
    x.corridors,
    x.factions,
    x.contents,
    options,
  );
const validate = (x: Fixture, p: unknown) =>
  validateScenarioPlan(
    x.context,
    x.composition,
    x.graph,
    x.placement,
    x.corridors,
    x.factions,
    x.contents,
    p,
  );
function success(r: Awaited<ReturnType<typeof run>>): ScenarioPlan {
  assert.equal(r.status, "success", JSON.stringify(r));
  if (r.status !== "success") throw Error();
  return r.plan;
}
test("one-room and empty-content dungeons use existing rooms, recommend rather than invent entrances, and provide a complete exploration fallback", async () => {
  for (const n of [1, 4]) {
    const x = await emptyScenarioFixture(n),
      p = success(await run(x));
    assert.equal(p.selectedTemplateId, "exploration");
    assert.equal(
      p.objectives.filter((o) => o.priority === "primary").length,
      1,
    );
    assert.equal(p.startingLocation.kind, "recommended-room");
    assert.equal(p.startingLocation.externalEntrance, false);
    assert.equal(p.roomGuides.length, n);
    assert.equal(p.keyCharacters.length, 0);
    assert.equal(p.factionContexts.length, 0);
    assert.equal((await validate(x, p)).valid, true);
    assert.equal(p.constraintEvaluation.feasibility, "structurally-feasible");
    if (n === 1)
      assert.equal(
        p.startingLocation.roomKey,
        p.objectives[0].targets.find((r) => r.kind === "room")!.roomKey,
      );
  }
});
test("scenario structure keeps actual references, Group quantities and immutable upstream inputs separate from GM suggestions", async () => {
  const x = await scenarioFixture(6),
    before = canonicalSerialize([
      x.context.recipe,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
      x.factions,
      x.contents,
    ]),
    r = await run(x),
    p = success(r);
  assert.equal((await validate(x, p)).valid, true);
  assert.equal(
    canonicalSerialize([
      x.context.recipe,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
      x.factions,
      x.contents,
    ]),
    before,
  );
  assert.ok(Object.isFrozen(p.objectives[0]));
  assert.ok(
    p.keyCharacters.every(
      (c) =>
        c.quantity ===
        x.contents.entities.find((e) => e.key === c.entityKey)!.quantity,
    ),
  );
  assert.ok(
    p.keyCharacters.every(
      (c) => !c.roles.some((r) => String(r).includes("prisoner")),
    ),
  );
  assert.equal(p.resolutions.length, 4);
  assert.ok(
    p.progression.potentiallyAvailableNodeKeys.includes(p.objectives[0].key),
  );
  assert.equal(p.statistics.objectiveCount, p.objectives.length);
  assert.equal(p.statistics.clueCount, p.clues.length);
});
test("GM and Player Markdown are separate projections and preserve stable output without exposing hidden titles, IDs, counts or proposals", async () => {
  const secret = "SCENARIO_PRIVATE_SENTINEL";
  const x = await scenarioFixture(4, (i) => {
      i.dungeonThemeSnapshot!.name = secret;
      for (const f of i.factions) {
        f.name = secret;
        f.description = secret;
        f.objectives = secret;
        f.gmNotes = secret;
      }
      for (const c of i.contents) {
        c.name = secret;
        c.description = secret;
        c.gmNotes = secret;
        c.attributes.secret = secret;
      }
      for (const t of i.encounters) {
        t.name = secret;
        t.description = secret;
        t.gmNotes = secret;
      }
      i.encounters[0].entries[0].visibility = "public";
      i.encounters[0].entries[0].publicDescription = "公開された足音";
    }),
    p = success(await run(x)),
    gm = buildGmScenarioProjection(x.context, p, x.contents, x.factions),
    player = buildPlayerBriefingProjection(p, x.contents),
    gmd = renderGmScenarioMarkdown(gm),
    pd = renderPlayerBriefingMarkdown(player);
  assert.match(gmd, /SCENARIO/);
  assert.ok(JSON.stringify(player).includes("公開された足音"));
  assert.ok(!JSON.stringify(player).includes(secret));
  assert.doesNotMatch(
    pd,
    /objective-|entity-|room-|clue-|faction-|resolution-|secret|GM判断|達成条件|Group|Encounter/,
  );
  assert.equal(
    pd,
    renderPlayerBriefingMarkdown(buildPlayerBriefingProjection(p, x.contents)),
  );
  assert.equal(gmd, renderGmScenarioMarkdown(gm));
  const forged = structuredClone(p);
  forged.playerBriefing.title = secret;
  assert.throws(() => buildPlayerBriefingProjection(forged, x.contents));
  assert.throws(() =>
    renderPlayerBriefingMarkdown({ ...gm, audience: "player" } as never),
  );
});
test("shared budgets, invalid upstream identities and cancellation never produce partial successful Scenarios", async () => {
  const x = await scenarioFixture(4),
    budget = createGenerationWorkBudget(120);
  budget.consume(20);
  const r = await run(x, { budget });
  assert.equal(r.status, "budget-exceeded");
  assert.equal(budget.used, 20 + r.metrics.workUnits);
  assert.ok(!("plan" in r));
  assert.equal(
    (await run(x, { signal: { aborted: true } })).status,
    "cancelled",
  );
  for (const options of [
    { attemptIndex: -1 },
    { attemptIndex: 0.5 },
    { budget: {} },
    { signal: {} },
  ])
    assert.equal((await run(x, options as never)).status, "invalid-input");
  const bad = structuredClone(x.contents);
  bad.statistics.totalQuantity++;
  const invalid = await composeScenario(
    x.context,
    x.composition,
    x.graph,
    x.placement,
    x.corridors,
    x.factions,
    bad,
  );
  assert.equal(invalid.status, "invalid-input");
  assert.equal(invalid.metrics.randomWords, 0);
});
test("Recipe replay at the largest safe attempt index is independent of unrelated RNG use and preserves Markdown", async () => {
  const x = await scenarioFixture(5),
    p = success(await run(x, { attemptIndex: Number.MAX_SAFE_INTEGER }));
  const rng = await x.context.randomStreams.create(["encounter", "unrelated"]);
  for (let n = 0; n < 40; n++) rng.nextUint32();
  const restored = await buildGenerationContext(
    await parseRecipeJson(
      JSON.stringify(await buildRecipeExport(x.context.recipe)),
    ),
  );
  assert.equal(restored.status, "ready");
  if (restored.status !== "ready") throw Error();
  const q = success(
    await composeScenario(
      restored.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
      x.factions,
      x.contents,
      { attemptIndex: Number.MAX_SAFE_INTEGER },
    ),
  );
  assert.equal(canonicalSerialize(p), canonicalSerialize(q));
  assert.equal((await validate(x, p)).metrics.randomWords, 0);
});
test("actual bare Piece-only input with no Theme, Factions, Encounters or Content still composes a one-room exploration", async () => {
  const { bareExplorationInput, completeScenarioPipeline } = await import(
    "./fixtures/scenarioFixture"
  );
  const x = await completeScenarioPipeline(
    await bareExplorationInput(),
    "bare-0",
  );
  assert.equal(x.stage, "complete");
  if (x.stage !== "complete") throw Error();
  const p = success(await run(x));
  assert.equal(p.selectedTemplateId, "exploration");
  assert.equal(p.roomGuides[0].roomThemeId, null);
  assert.equal(p.keyCharacters.length, 0);
  assert.ok(p.title.text.startsWith("ダンジョン"));
});
test("cancellation during upstream and normal reachability work is bounded, and Scenario-only options do not silently change Recipe behavior", async () => {
  const x = await scenarioFixture(8);
  let reads = 0;
  const cancelled = await run(x, {
    signal: {
      get aborted() {
        return ++reads > 120;
      },
    },
  });
  assert.equal(cancelled.status, "cancelled");
  assert.ok(cancelled.metrics.workUnits > 0);
  assert.equal(
    (await run(x, { enabled: false } as never)).status,
    "invalid-input",
  );
});
