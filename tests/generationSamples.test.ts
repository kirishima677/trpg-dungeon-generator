import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { applyGeneratedDungeon, generateDungeonCandidate } from "../src/application/generation";
import { parseProfileJson } from "../src/generation/profileJson";
import { buildGenerationPreview, defaultPreviewLayers } from "../src/generation/workspace/preview";
import { canonicalSerialize } from "../src/model/generation/canonical";
import { buildGenerationContext } from "../src/model/generation/context";
import { validateIntegratedDungeonPlan } from "../src/model/generation/integrated";
import { isBuiltinProfile, settingsOf } from "../src/model/generation/profile";
import { parseRecipeJson } from "../src/model/generation/recipe";
import { integratedTime } from "./fixtures/integratedGenerationFixture";

const cases = [
  { id: "basic", seed: "generation-ui-0", rooms: 7, cycles: 0, factions: 0, encounters: 0 },
  { id: "branching", seed: "branching-0", rooms: 7, cycles: 1, factions: 0, encounters: 0 },
  { id: "ruined-temple", seed: "ruins-0", rooms: 5, cycles: 1, factions: 0, encounters: 3 },
  { id: "faction-fortress", seed: "castle-5", rooms: 8, cycles: 2, factions: 3, encounters: 7 },
] as const;
const options = {
  clock: () => integratedTime,
  idFactory: (kind: string, key: string) =>
    `sample-${kind}-${Buffer.from(key).toString("hex").slice(0, 85)}`,
};
const ruleContents = (rules: { id: string }[]) =>
  rules.map(({ id, ...rule }) => canonicalSerialize(rule)).sort();

for (const sample of cases) {
  test(`shipped ${sample.id} files import and reproduce an independently validated, saveable candidate`, async () => {
    const root = new URL(`../public/samples/generation/${sample.id}/`, import.meta.url);
    const [recipeJson, profileJson, map] = await Promise.all(
      ["recipe.json", "profile.json", "map.svg"].map(file => readFile(new URL(file, root), "utf8")),
    );
    const recipe = await parseRecipeJson(recipeJson);
    const [profile] = parseProfileJson(profileJson);
    assert.equal(recipe.seed, sample.seed);
    assert.ok(profile && !isBuiltinProfile(profile.id));
    const settings = settingsOf(profile), original = recipe.inputSnapshot.effectiveSettings;
    assert.deepEqual(
      { ...settings, roomComposition: undefined },
      { ...original, roomComposition: undefined },
    );
    assert.deepEqual(
      ruleContents(settings.roomComposition.roomThemeRules),
      ruleContents(original.roomComposition.roomThemeRules),
    );
    assert.deepEqual(
      ruleContents(settings.roomComposition.adjacencyRules),
      ruleContents(original.roomComposition.adjacencyRules),
    );

    const prepared = await buildGenerationContext(recipe);
    assert.equal(prepared.status, "ready");
    const [run, repeat] = await Promise.all([
      generateDungeonCandidate(recipe, options),
      generateDungeonCandidate(await parseRecipeJson(recipeJson), options),
    ]);
    assert.equal(run.status, "success");
    assert.equal(repeat.status, "success");
    const { candidate } = run;
    assert.deepEqual(candidate.plan, repeat.candidate.plan);
    assert.deepEqual(candidate.report, repeat.candidate.report);
    assert.ok((await validateIntegratedDungeonPlan(prepared.context, structuredClone(candidate.plan))).valid);

    const { roomCount, factions, encounters, objectives, clues, entityGroups } = candidate.plan.statistics;
    const graph = candidate.plan.plans.graph.statistics;
    assert.equal(roomCount, sample.rooms);
    assert.equal(factions, sample.factions);
    assert.equal(encounters, sample.encounters);
    assert.equal(graph.independentCycleCount, sample.cycles);
    if (sample.id === "branching") {
      assert.equal(graph.normalBranchingVertexCount, 3);
      assert.equal(graph.normalIndependentCycleCount, 1);
    }
    if (sample.id === "ruined-temple") {
      assert.ok(objectives > 0 && clues > 0);
      assert.equal(recipe.inputSnapshot.roomThemes.length, 3);
    }
    if (sample.id === "faction-fortress") {
      assert.ok(entityGroups > 0);
      assert.equal(candidate.plan.statistics.contestedRooms, 1);
    }
    assert.equal(map.trim(), buildGenerationPreview(candidate, "player", defaultPreviewLayers()).svg);
    assert.ok(!map.includes('stroke-dasharray="6 4"'));
    for (const faction of candidate.document.factions)
      assert.ok(!map.includes(faction.factionSnapshot.name));

    let written: unknown;
    const saved = await applyGeneratedDungeon(candidate, {
      async createGenerated(document) {
        written = document;
        return "created";
      },
    });
    assert.equal(saved.status, "saved");
    assert.deepEqual(written, candidate.document);
  });
}
