import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import { test } from "node:test";
import { DungeonDB } from "../src/db/db";
import { applyGeneratedDungeon, generateDungeonCandidate } from "../src/application/generation";
import { prepareGeneration } from "../src/application/generation/prepareGeneration";
import { createDungeonRepository } from "../src/repository/dungeonRepository";
import { createContentRepository } from "../src/repository/contentRepository";
import { createPieceRepository } from "../src/repository/pieceRepository";
import { createGenerationInputReader } from "../src/repository/generationInputReader";
import { createGenerationProfileRepository } from "../src/repository/generationProfileRepository";
import { buildGenerationPreview, defaultPreviewLayers } from "../src/generation/workspace/preview";
import { CONTENT_KINDS } from "../src/model/content";
import { resolveRoomTheme } from "../src/model/roomThemeResolver";
import { resolveFaction } from "../src/model/factionResolver";
import { resolveEncounter } from "../src/model/encounter/resolver";
import { resolveDungeonThemeSelection, resolveEncounterSelection, resolveFactionSelection, resolveRoomThemeSelection } from "../src/model/themeSelection";
import { buildGenerationContext } from "../src/model/generation/context";
import { validateIntegratedDungeonPlan } from "../src/model/generation/integrated";
import { duplicateGenerationProfile, GENERATION_LIMITS } from "../src/model/generation/profile";
import { parseRecipeJson } from "../src/model/generation/recipe";
import { snapshotByteSize } from "../src/model/generation/snapshot";
import { contentPackCases, importPack, packRunOptions, readPack } from "./fixtures/contentPackFixture";

const coreFiles = readPack(contentPackCases[0]);
const assets = Promise.all(contentPackCases.map(async spec => ({
  spec,
  files: await (spec.tag === "core" ? coreFiles : readPack(spec)),
})));

for (const spec of contentPackCases) {
  test(`${spec.folder}: existing imports produce the distributed Recipe and an independently valid, saveable candidate`, async () => {
    const pack = (await assets).find(pack => pack.spec === spec);
    assert.ok(pack);
    const { files } = pack, core = await coreFiles;
    const database = new DungeonDB(`content-packs-${spec.folder}`);
    try {
      if (spec.tag !== "core") await importPack(database, core);
      await importPack(database, files);
      assert.equal(await database.dungeons.count(), 0);
      const exported = await parseRecipeJson(files.recipeJson);
      assert.equal(exported.seed, `phase403-${spec.tag}-${spec.profile}-00`);
      assert.equal(exported.sourceProfileId, `fantasy-${spec.tag}-profile-${spec.profile}`);
      const prepared = await prepareGeneration({
        generationProfileId: exported.sourceProfileId,
        dungeonThemeId: files.theme.id,
        seed: exported.seed,
      }, createGenerationInputReader(database));
      assert.equal(prepared.status, "ready");
      assert.deepEqual(prepared.context.recipe, exported);
      const [run, replay] = await Promise.all([
        generateDungeonCandidate(prepared.context.recipe, packRunOptions),
        generateDungeonCandidate(exported, packRunOptions),
      ]);
      assert.equal(run.status, "success");
      assert.equal(replay.status, "success");
      const { candidate } = run;
      assert.deepEqual(candidate.plan, replay.candidate.plan);
      assert.deepEqual(candidate.report, replay.candidate.report);
      assert.ok((await validateIntegratedDungeonPlan(prepared.context, structuredClone(candidate.plan))).valid);
      assert.equal(candidate.plan.statistics.roomCount, spec.rooms);
      assert.equal(candidate.plan.statistics.factions, spec.factions);
      assert.equal(candidate.plan.statistics.encounters, spec.encounters);
      assert.equal(candidate.plan.plans.graph.statistics.normalConnectedComponentCount, 1);
      assert.ok(candidate.plan.statistics.corridorCells > 0);
      assert.ok(candidate.plan.statistics.entityGroups > 0);
      assert.ok(candidate.plan.statistics.objectives > 0 && candidate.plan.statistics.clues > 0);
      const player = buildGenerationPreview(candidate, "player", defaultPreviewLayers());
      assert.equal(files.map.trim(), player.svg);
      const published = JSON.stringify(player);
      for (const entity of candidate.document.entities)
        if (entity.gmNotes) assert.ok(!published.includes(entity.gmNotes), entity.id);
      for (const faction of candidate.document.factions)
        assert.ok(!published.includes(faction.factionSnapshot.name));
      assert.ok(!published.includes(candidate.document.id));
      assert.ok(!files.map.includes('stroke-dasharray="6 4"'));

      const repository = createDungeonRepository(database);
      assert.equal((await applyGeneratedDungeon(candidate, repository)).status, "saved");
      assert.deepEqual(await repository.load(candidate.document.id), candidate.document);

      for (const report of Object.values(await importPack(database, files))) {
        assert.equal(report.added + report.skipped + report.reidentified, 0);
      }
      assert.equal(await database.pieceLibrary.count(), core.pieces.length);
    } finally {
      await database.delete();
    }
  });
}

test("all packs coexist with resolved explicit selections, shared definitions and bounded snapshots", async () => {
  const all = await assets;
  const database = new DungeonDB("content-packs-coexistence");
  try {
    for (const { files } of all) await importPack(database, files);
    assert.equal(await database.contentDefinitions.count(), 84);
    const reader = createGenerationInputReader(database);
    const usedPieces = new Set<string>(), selectableContents = new Set<string>();
    for (const { spec, files } of all) {
      const { theme } = files;
      const first = await prepareGeneration({
        generationProfileId: `fantasy-${spec.tag}-profile-${spec.profile}`,
        dungeonThemeId: theme.id,
        seed: `phase403-${spec.tag}-${spec.profile}-00`,
      }, reader);
      assert.equal(first.status, "ready");
      const input = first.context.recipe.inputSnapshot;
      for (const room of files.rooms) {
        const resolved = resolveRoomTheme({ dungeonTheme: theme, roomTheme: room, pieces: input.pieces, contents: input.contents });
        assert.ok(resolved.pieceCandidates.length, room.id);
        assert.ok(resolved.requiredContents.every(entry => entry.status === "resolved" && !entry.conflict), room.id);
        assert.ok(!resolved.warnings.some(warning => ["missing-id", "kind-mismatch", "room-theme-excluded"].includes(warning.code)), room.id);
        for (const { piece } of resolved.pieceCandidates) usedPieces.add(piece.id);
        for (const kind of CONTENT_KINDS) {
          for (const c of resolved.contentCandidates[kind]) {
            assert.ok(c.tags.includes(spec.tag) || c.tags.includes("core"), c.id);
            selectableContents.add(c.id);
          }
        }
        assert.deepEqual(resolveEncounterSelection(room.encounterSelection, input.encounters).warnings, []);
      }
      for (const faction of files.factions) {
        const resolved = resolveFaction(faction, input.contents, input.roomThemes, theme);
        assert.deepEqual(resolved.warnings, []);
        assert.ok(resolved.roomThemes.length > 0);
        assert.deepEqual(resolveEncounterSelection(faction.encounterSelection, input.encounters).warnings, []);
      }
      for (const encounter of files.encounters) {
        const applicable = resolveRoomThemeSelection(encounter.applicability.roomThemeSelection, input.roomThemes);
        assert.deepEqual(applicable.warnings, []);
        assert.deepEqual(resolveDungeonThemeSelection(encounter.applicability.dungeonThemeSelection, all.map(p => p.files.theme)).candidates, [theme]);
        for (const { candidates } of resolveEncounter(encounter, undefined, [], input.contents).entries)
          assert.ok(candidates.length > 0, encounter.id);
        for (const role of encounter.factionRoles)
          assert.ok(resolveFactionSelection(role.factionSelection, input.factions).candidates.length >= encounter.factionRoles.length);
      }
      for (const profile of files.profiles) {
        const p = await prepareGeneration({ generationProfileId: profile.id, dungeonThemeId: theme.id, seed: `phase403-${spec.tag}-${profile.id.split("-profile-")[1]}-00` }, reader);
        assert.equal(p.status, "ready", profile.id);
        const { recipe, preflight } = p.context;
        assert.equal(recipe.inputSnapshot.contents.length, 84);
        assert.ok(snapshotByteSize(recipe.inputSnapshot) <= GENERATION_LIMITS.snapshotBytes);
        assert.ok(preflight.candidates.rooms.every(room => room.kind === "themed" && room.theme.tags.includes(spec.tag)));
        assert.ok(preflight.candidates.factions.every(entry => entry.definition.tags.includes(spec.tag)));
        assert.ok(preflight.candidates.encounters.every(entry => entry.definition.tags.includes(spec.tag)));
        const run = await generateDungeonCandidate(recipe, packRunOptions);
        assert.equal(run.status, "success", profile.id);
        assert.ok(run.candidate.document.entities.every(entity => entity.contentSnapshot.tags.some(tag => tag === "core" || tag === spec.tag)));
      }
    }
    assert.equal(usedPieces.size, 16);
    assert.equal(selectableContents.size, 84);
  } finally {
    await database.delete();
  }
});

test("reimports use the existing collision rules and edited Profiles leave distributed snapshots reproducible", async () => {
  const core = await coreFiles;
  const database = new DungeonDB("content-pack-collision");
  try {
    await importPack(database, core);
    const contentRepository = createContentRepository(database), original = core.contents[0];
    assert.ok(original);
    const collision = { ...original, name: "別定義" };
    assert.deepEqual(await contentRepository.saveMany([original], "skip"), { added: 0, reused: 1, skipped: 0, reidentified: 0 });
    assert.deepEqual(await contentRepository.saveMany([collision], "skip"), { added: 0, reused: 0, skipped: 1, reidentified: 0 });
    assert.deepEqual(await contentRepository.saveMany([collision], "new-id"), { added: 1, reused: 0, skipped: 0, reidentified: 1 });
    assert.deepEqual(await contentRepository.get(original.id), original);
    const pieceRepository = createPieceRepository(database), piece = core.pieces[0];
    assert.ok(piece);
    await assert.rejects(pieceRepository.importAll([{ ...piece, name: "異なるピース" }]), /衝突/);
    assert.deepEqual(await pieceRepository.get(piece.id), piece);

    const originalRecipe = await parseRecipeJson(core.recipeJson);
    const profileRepository = createGenerationProfileRepository(database);
    const [profile] = core.profiles;
    assert.ok(profile);
    const copy = duplicateGenerationProfile(profile);
    copy.scale.roomCount = { min: 4, max: 4 };
    const saved = await profileRepository.save(copy, null);
    const prepared = await prepareGeneration({
      generationProfileId: saved.id,
      dungeonThemeId: core.theme.id,
      seed: originalRecipe.seed,
    }, createGenerationInputReader(database));
    assert.equal(prepared.status, "ready");
    assert.notEqual(prepared.context.recipe.inputFingerprint.value, originalRecipe.inputFingerprint.value);
    const run = await generateDungeonCandidate(prepared.context.recipe, packRunOptions);
    assert.equal(run.status, "success");
    assert.equal(run.candidate.plan.statistics.roomCount, 4);
    assert.deepEqual(await profileRepository.get(profile.id), profile);
    assert.equal((await buildGenerationContext(originalRecipe)).status, "ready");
    assert.deepEqual(await parseRecipeJson(core.recipeJson), originalRecipe);
  } finally {
    await database.delete();
  }
});
