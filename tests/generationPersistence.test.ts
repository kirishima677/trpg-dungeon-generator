import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import Dexie from "dexie";
import { db, DungeonDB } from "../src/db/db";
import { createGenerationProfileRepository } from "../src/repository/generationProfileRepository";
import { createGenerationInputReader } from "../src/repository/generationInputReader";
import { prepareGeneration } from "../src/application/generation/prepareGeneration";
import { buildGenerationContext } from "../src/model/generation/context";
import {
  buildRecipeExport,
  parseRecipeJson,
} from "../src/model/generation/recipe";
import {
  GENERATION_PRESETS,
  normalizeProfileDraft,
} from "../src/model/generation/profile";
import {
  generationProfileFixture,
  generationSnapshotFixture,
} from "./fixtures/generationFixture";
import { themeFixture } from "./fixtures/themeFixture";
import { entityDungeon } from "./fixtures/entityFixture";
import { canonicalSerialize } from "../src/model/generation/canonical";
import { weightedPick } from "../src/model/random";
import type { GenerationContext } from "../src/model/generation/context";
let notifications = 0;
const repository = createGenerationProfileRepository(db, () => notifications++),
  reader = createGenerationInputReader();
beforeEach(async () => {
  for (const table of db.tables) await table.clear();
  notifications = 0;
});
after(async () => {
  await db.delete();
});
async function populate() {
  const s = generationSnapshotFixture();
  await repository.saveMany([s.profileSnapshot], "skip");
  await db.contentDefinitions.bulkAdd(s.contents);
  await db.roomThemes.bulkAdd(s.roomThemes);
  await db.factionDefinitions.bulkAdd(s.factions);
  await db.encounterTemplates.bulkAdd(s.encounters);
  return s;
}
test("repository creates and updates with monotonic CAS; stale writes and deletes preserve current content", async () => {
  const p = generationProfileFixture(),
    saved = await repository.save(normalizeProfileDraft(p), null);
  assert.equal(notifications, 1);
  const one = await repository.get(saved.id),
    two = await repository.get(saved.id);
  assert.ok(one && two);
  const next = await repository.save(
    { ...one, name: "updated" },
    one.updatedAt,
  );
  assert.ok(next.updatedAt > one.updatedAt);
  assert.equal(next.createdAt, one.createdAt);
  await assert.rejects(
    () => repository.save({ ...two, name: "stale" }, two.updatedAt),
    /別ウィンドウ/,
  );
  await assert.rejects(
    () => repository.delete(two.id, two.updatedAt),
    /別ウィンドウ/,
  );
  assert.equal((await repository.get(p.id))?.name, "updated");
  assert.equal(notifications, 2);
  await repository.delete(next.id, next.updatedAt);
  assert.equal((await repository.list()).length, 0);
  assert.equal(notifications, 3);
});
test("batch import reuses content, skips or reidentifies collisions and validates all records before writing", async () => {
  const p = generationProfileFixture();
  await repository.saveMany([p], "skip");
  assert.deepEqual(
    await repository.saveMany(
      [{ ...p, updatedAt: "2026-12-01T00:00:00.000Z" }],
      "new-id",
    ),
    { added: 0, reused: 1, skipped: 0, reidentified: 0 },
  );
  assert.equal(
    (await repository.saveMany([{ ...p, name: "different" }], "skip")).skipped,
    1,
  );
  const result = await repository.saveMany(
    [{ ...p, name: "different" }],
    "new-id",
  );
  assert.equal(result.reidentified, 1);
  assert.equal((await repository.list()).length, 2);
  const before = notifications;
  await assert.rejects(() =>
    repository.saveMany(
      [
        { ...p, id: "valid-new" },
        {
          ...p,
          id: "invalid",
          scale: { ...p.scale, roomCount: { min: 0, max: 1 } },
        },
      ],
      "skip",
    ),
  );
  assert.equal(await db.generationProfiles.get("valid-new"), undefined);
  assert.equal(notifications, before);
});
test("a failed batch rolls back earlier writes and emits no notification", async () => {
  const p = generationProfileFixture(),
    hook = (_key: unknown, obj: { id: string }) => {
      if (obj.id === "fail") throw new Error("simulated disk failure");
    };
  db.generationProfiles.hook("creating", hook);
  try {
    await assert.rejects(
      () =>
        repository.saveMany(
          [
            { ...p, id: "first" },
            { ...p, id: "fail" },
          ],
          "skip",
        ),
      /disk failure/,
    );
  } finally {
    db.generationProfiles.hook("creating").unsubscribe(hook);
  }
  assert.equal(await db.generationProfiles.count(), 0);
  assert.equal(notifications, 0);
});
test("built-in templates cannot be saved, deleted or imported over their reserved IDs", async () => {
  for (const p of GENERATION_PRESETS) {
    assert.throws(() => repository.save(p, null), /読み取り専用/);
    assert.throws(() => repository.delete(p.id, p.updatedAt), /読み取り専用/);
    assert.throws(() => repository.saveMany([p], "new-id"), /読み取り専用/);
  }
  const result = await prepareGeneration(
    { generationProfileId: GENERATION_PRESETS[0].id, seed: "preset" },
    reader,
  );
  assert.equal(result.status, "ready");
  assert.equal(await db.generationProfiles.count(), 0);
});
test("input reader acquires all tables within one transaction and includes fixed built-in pieces", async () => {
  const s = await populate(),
    seen = new Set<string>(),
    original = db.generationProfiles.get.bind(db.generationProfiles);
  const hook = () => {
    const tx = Dexie.currentTransaction;
    assert.ok(tx);
    for (const name of tx.storeNames) seen.add(name);
  };
  db.generationProfiles.hook("reading", (value) => {
    hook();
    return value;
  });
  const data = await reader.read({ generationProfileId: s.profileSnapshot.id });
  assert.deepEqual(
    [...seen].sort(),
    [
      "generationProfiles",
      "dungeonThemes",
      "pieceLibrary",
      "contentDefinitions",
      "roomThemes",
      "factionDefinitions",
      "encounterTemplates",
    ].sort(),
  );
  assert.equal(data.pieces.length, s.pieces.length);
  assert.ok(original); // independent API stays available
  assert.deepEqual(data.contents, s.contents);
  assert.ok(!("dungeonTheme" in data));
});
test("request seed/overrides prepare once without mutating profile, libraries or settings; restoration survives all deletions", async () => {
  const s = await populate(),
    original = canonicalSerialize(await repository.get(s.profileSnapshot.id));
  const result = await prepareGeneration(
    {
      generationProfileId: s.profileSnapshot.id,
      seed: "e\u0301",
      overrides: { roomCount: { min: 2, max: 3 } },
    },
    reader,
  );
  assert.equal(result.status, "ready");
  if (result.status !== "ready") return;
  const context = result.context;
  assert.equal(context.recipe.seed, "é");
  assert.deepEqual(context.settings.scale.roomCount, { min: 2, max: 3 });
  assert.equal(
    canonicalSerialize(await repository.get(s.profileSnapshot.id)),
    original,
  );
  const json = JSON.stringify(await buildRecipeExport(context.recipe)),
    candidateBefore = canonicalSerialize(context.preflight);
  for (const t of db.tables) await t.clear();
  const imported = await parseRecipeJson(json),
    restored = await buildGenerationContext(imported);
  assert.equal(restored.status, "ready");
  if (restored.status !== "ready") return;
  assert.equal(canonicalSerialize(restored.context.preflight), candidateBefore);
  assert.equal(canonicalSerialize(context.preflight), candidateBefore);
  assert.equal((await repository.list()).length, 0);
  assert.equal(await db.contentDefinitions.count(), 0);
  const a = await context.randomStreams.create(["composition"]),
    b = await restored.context.randomStreams.create(["composition"]);
  assert.deepEqual(
    Array.from({ length: 20 }, () => a.nextUint32()),
    Array.from({ length: 20 }, () => b.nextUint32()),
  );
});
test("omitted seed generates valid random seed; missing Profile/Theme, invalid override and read failures produce no partial context", async () => {
  await populate();
  const id = generationProfileFixture().id,
    auto = await prepareGeneration({ generationProfileId: id }, reader);
  assert.equal(auto.status, "ready");
  if (auto.status === "ready")
    assert.match(auto.context.recipe.seed, /^[0-9a-f]{32}$/);
  for (const request of [
    { generationProfileId: "missing" },
    { generationProfileId: id, dungeonThemeId: "missing" },
    { generationProfileId: id, seed: "" },
    { generationProfileId: id, overrides: { maxMapWidthCells: 999 } },
  ]) {
    const result = await prepareGeneration(request, reader);
    assert.equal(result.status, "invalid-input");
    assert.ok(!("context" in result));
  }
  const failure = await prepareGeneration(
    { generationProfileId: id },
    {
      read: async () => {
        throw new Error("storage offline");
      },
    },
  );
  assert.equal(failure.status, "invalid-input");
  assert.equal(failure.diagnostics[0].code, "GENERATION_INPUT_READ_FAILED");
  const theme = themeFixture();
  theme.pieceSelection.mode = "all";
  for (const p of Object.values(theme.contentSelection)) p.mode = "all";
  await db.dungeonThemes.add(theme);
  const result = await prepareGeneration(
    { generationProfileId: id, dungeonThemeId: theme.id, seed: "theme" },
    reader,
  );
  assert.equal(result.status, "ready");
  if (result.status === "ready")
    assert.equal(
      result.context.recipe.inputSnapshot.dungeonThemeSnapshot?.id,
      theme.id,
    );
});
test("duplicate built-in/user piece IDs fail preparation instead of silently replacing geometry", async () => {
  const s = await populate();
  await db.pieceLibrary.put(s.pieces[0]);
  const result = await prepareGeneration(
    { generationProfileId: s.profileSnapshot.id, seed: "duplicate" },
    reader,
  );
  assert.equal(result.status, "invalid-input");
  assert.match(result.diagnostics[0].message, /重複/);
});
test("theme/profile/request → weighted candidates → edited libraries → Recipe restoration repeats both draws", async () => {
  const s = await populate(),
    theme = themeFixture();
  theme.pieceSelection.mode = "all";
  theme.roomThemeSelection.mode = "all";
  for (const policy of Object.values(theme.contentSelection))
    policy.mode = "all";
  await db.dungeonThemes.add(theme);
  const before = await prepareGeneration(
    {
      generationProfileId: s.profileSnapshot.id,
      dungeonThemeId: theme.id,
      seed: "integrated-weighted",
      overrides: { roomCount: { min: 3, max: 4 } },
    },
    reader,
  );
  assert.equal(before.status, "ready");
  if (before.status !== "ready") return;
  async function draw(context: GenerationContext) {
    const r = await context.randomStreams.create([
      "verification",
      "composition",
    ]);
    const room = weightedPick(
      r,
      context.preflight.candidates.rooms.map((value) => ({
        value,
        weight: value.weight,
      })),
    );
    const p = await context.randomStreams.create(["verification", "piece"]);
    const piece = weightedPick(
      p,
      room.pieces.map((value) => ({
        value: value.definition.id,
        weight: value.weight,
      })),
    );
    return { room: room.kind === "themed" ? room.theme.id : "unthemed", piece };
  }
  const original = await draw(before.context),
    json = JSON.stringify(await buildRecipeExport(before.context.recipe));
  await db.contentDefinitions.update(s.contents[0].id, {
    name: "changed source",
  });
  await db.roomThemes.clear();
  await db.dungeonThemes.clear();
  const old = (await repository.get(s.profileSnapshot.id))!;
  await repository.save({ ...old, name: "changed profile" }, old.updatedAt);
  const restored = await buildGenerationContext(await parseRecipeJson(json));
  assert.equal(restored.status, "ready");
  if (restored.status !== "ready") return;
  assert.deepEqual(await draw(restored.context), original);
  assert.deepEqual(
    restored.context.preflight.candidates,
    before.context.preflight.candidates,
  );
  assert.notEqual(
    (await repository.get(old.id))?.name,
    restored.context.recipe.inputSnapshot.profileSnapshot.name,
  );
});
test("over-count libraries fail in the reader before materializing a partial snapshot", async () => {
  const s = await populate();
  await db.roomThemes.bulkAdd(
    Array.from({ length: 500 }, (_, i) => ({
      ...s.roomThemes[0],
      id: `over-${i}`,
    })),
  );
  await assert.rejects(
    () => reader.read({ generationProfileId: s.profileSnapshot.id }),
    /件数.*上限/,
  );
  const result = await prepareGeneration(
    { generationProfileId: s.profileSnapshot.id },
    reader,
  );
  assert.equal(result.status, "invalid-input");
  assert.ok(!("context" in result));
});
test("v6→latest adds generationProfiles and persistence metadata and preserves every earlier raw record byte-for-byte", async () => {
  db.close();
  await Dexie.delete("TRPGDungeonDB");
  const old = new Dexie("TRPGDungeonDB");
  old.version(6).stores({
    dungeons: "id,name,updatedAt",
    pieceLibrary: "id,name,shape",
    settings: "key",
    contentDefinitions: "id,kind,name,updatedAt",
    dungeonThemes: "id,name,genre,category,updatedAt",
    roomThemes: "id,name,genre,category,updatedAt",
    factionDefinitions: "id,name,genre,category,updatedAt",
    encounterTemplates: "id,name,genre,category,updatedAt",
  });
  await old.open();
  const d = entityDungeon(),
    records = [
      ["dungeons", d],
      ["pieceLibrary", { id: "piece", name: "raw legacy", custom: true }],
      ["settings", { key: "setting", value: { secret: "KEEP" } }],
      ["contentDefinitions", { id: "content", name: "raw" }],
      ["dungeonThemes", { id: "theme", name: "raw" }],
      ["roomThemes", { id: "room", name: "raw" }],
      ["factionDefinitions", { id: "faction", name: "raw" }],
      ["encounterTemplates", { id: "encounter", name: "raw" }],
    ] as const;
  for (const [table, record] of records) await old.table(table).add(record);
  old.close();
  const next = new DungeonDB();
  try {
    await next.open();
    assert.equal(next.verno, 8);
    assert.equal(await next.generationProfiles.count(), 0);
    assert.equal(next.tables.length, 10);
    for (const [table, record] of records)
      assert.equal(
        JSON.stringify((await next.table(table === 'dungeons' ? 'dungeonDocuments' : table).toArray())[0]),
        JSON.stringify(record),
      );
  } finally {
    await next.delete();
    await db.open();
  }
});
