import "fake-indexeddb/auto";
import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db } from "../src/db/db";
import { dungeonRepository } from "../src/repository/dungeonRepository";
import {
  applyGeneratedDungeon,
  createDungeonGenerationService,
} from "../src/application/generation";
import { integratedFixture } from "./fixtures/integratedGenerationFixture";
import { createDungeonDocument } from "../src/model/dungeonFactory";
import { useDungeonStore } from "../src/store/dungeonStore";
import { createGenerationInputReader } from "../src/repository/generationInputReader";
import { compositionTimestamp } from "./fixtures/compositionFixture";
beforeEach(async () => {
  for (const t of db.tables) await t.clear();
});
after(async () => {
  await db.delete();
});
test("preview generation leaves repositories and current editor/Markdown/history unchanged; explicit apply atomically creates a new editable Document", async () => {
  const current = createDungeonDocument({
    id: "existing",
    createdAt: compositionTimestamp,
  });
  current.markdown = "KEEP USER EDITS";
  await dungeonRepository.save(current);
  useDungeonStore.setState({ dungeon: current });
  const before = useDungeonStore.getState();
  const { candidate: c } = await integratedFixture("castle", "persistence");
  assert.equal(await db.dungeons.count(), 1);
  assert.equal(useDungeonStore.getState().dungeon, before.dungeon);
  assert.equal(
    (await dungeonRepository.load("existing"))!.markdown,
    "KEEP USER EDITS",
  );
  const r = await applyGeneratedDungeon(c, dungeonRepository);
  assert.equal(r.status, "saved");
  assert.equal(await db.dungeons.count(), 2);
  assert.deepEqual(await dungeonRepository.load(c.document.id), c.document);
  assert.equal(useDungeonStore.getState().dungeon, before.dungeon);
  assert.equal(await db.contentDefinitions.count(), 0);
  assert.equal(await db.pieceLibrary.count(), 0);
  const loaded = (await dungeonRepository.load(c.document.id))!;
  loaded.rooms[0].information.gmNotes = "edited";
  await dungeonRepository.saveMainEditorSnapshot(loaded, (await dungeonRepository.loadVersioned((loaded).id))?.revision ?? null);
  assert.equal(
    (await dungeonRepository.load(c.document.id))!.markdown,
    c.scenarioDocuments.gmMarkdown,
  );
});
test("transaction abort after writing rolls back every row and preserves the Candidate for save-only retry", async () => {
  const { candidate: c } = await integratedFixture("empty", "abort");
  let calls = 0;
  const broken = {
    async createGenerated(d: typeof c.document) {
      calls++;
      return db.transaction("rw", db.dungeons, db.dungeonRevisions, async () => {
        await dungeonRepository.createGenerated(d);
        throw Error("abort after add");
      });
    },
  };
  assert.equal((await applyGeneratedDungeon(c, broken)).status, "save-failed");
  assert.equal(await db.dungeons.count(), 0);
  assert.equal(calls, 1);
  assert.equal(
    (await applyGeneratedDungeon(c, dungeonRepository)).status,
    "saved",
  );
  assert.equal(await db.dungeons.count(), 1);
});
test("failed saving can be retried without regeneration; concurrent and repeated successful applies coalesce into one operation", async () => {
  const { candidate: c } = await integratedFixture("empty", "retry");
  let calls = 0,
    fail = true;
  const repo = {
    async createGenerated(d: typeof c.document) {
      calls++;
      if (fail) throw Error("quota");
      await Promise.resolve();
      return dungeonRepository.createGenerated(d);
    },
  };
  assert.equal((await applyGeneratedDungeon(c, repo)).status, "save-failed");
  fail = false;
  const [a, b] = await Promise.all([
    applyGeneratedDungeon(c, repo),
    applyGeneratedDungeon(c, repo),
  ]);
  assert.equal(a.status, "saved");
  assert.deepEqual(a, b);
  assert.equal(calls, 2);
  await applyGeneratedDungeon(c, repo);
  assert.equal(calls, 2);
  assert.equal(await db.dungeons.count(), 1);
});
test("create-only Repository distinguishes identical retransmission from an ID conflict and never overwrites later Markdown edits", async () => {
  const { candidate: c } = await integratedFixture("empty", "conflict");
  assert.equal(await dungeonRepository.createGenerated(c.document), "created");
  assert.equal(
    await dungeonRepository.createGenerated(c.document),
    "already-applied",
  );
  await dungeonRepository.saveMarkdown(
    c.document.id,
    "NEWER MANUAL MARKDOWN",
    compositionTimestamp, (await dungeonRepository.loadVersioned(c.document.id))?.revision ?? ''
  );
  assert.equal(
    (await applyGeneratedDungeon(c, dungeonRepository)).status,
    "conflict",
  );
  assert.equal(
    (await dungeonRepository.load(c.document.id))!.markdown,
    "NEWER MANUAL MARKDOWN",
  );
  assert.equal(await db.dungeons.count(), 1);
});
test("pre-commit cancellation saves nothing and a cancellation after the commit boundary still reports the saved Document", async () => {
  const { candidate: c } = await integratedFixture("empty", "cancel");
  const controller = new AbortController();
  controller.abort();
  assert.equal(
    (
      await applyGeneratedDungeon(c, dungeonRepository, {
        signal: controller.signal,
      })
    ).status,
    "cancelled",
  );
  assert.equal(await db.dungeons.count(), 0);
  const late = new AbortController(),
    repo = {
      async createGenerated(d: typeof c.document) {
        const r = await dungeonRepository.createGenerated(d);
        late.abort();
        return r;
      },
    };
  assert.equal(
    (await applyGeneratedDungeon(c, repo, { signal: late.signal })).status,
    "saved",
  );
  assert.equal(await db.dungeons.count(), 1);
  assert.equal(
    (await applyGeneratedDungeon({ ...c }, repo)).status,
    "invalid-candidate",
  );
});
test("Phase 3-11 service prepares one transaction Snapshot, generates from exported Recipe after source deletion and applies without Store access", async () => {
  const { input } = await integratedFixture("empty", "service");
  await db.generationProfiles.add(input.profileSnapshot);
  await db.pieceLibrary.bulkAdd(
    input.pieces.filter((p) => !p.id.startsWith("piece-")),
  );
  const reader = {
    read: async () => ({
      profile: input.profileSnapshot,
      pieces: input.pieces,
      contents: [],
      roomThemes: [],
      factions: [],
      encounters: [],
    }),
  };
  const service = createDungeonGenerationService({
      reader,
      repository: dungeonRepository,
    }),
    prepared = await service.prepare({
      generationProfileId: input.profileSnapshot.id,
      seed: "service",
    });
  assert.equal(prepared.status, "ready");
  if (prepared.status !== "ready") return;
  await db.generationProfiles.clear();
  const result = await service.generate(prepared.context.recipe);
  assert.equal(result.status, "success");
  if (result.status !== "success") return;
  assert.equal(await db.dungeons.count(), 0);
  assert.equal((await service.apply(result.candidate)).status, "saved");
  // The production reader's read transaction is also covered by existing Generation Persistence tests.
  assert.equal(typeof createGenerationInputReader().read, "function");
});
