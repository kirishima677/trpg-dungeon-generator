import 'fake-indexeddb/auto';
import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import Dexie from 'dexie';
import { db, DungeonDB } from '../src/db/db';
import { dungeonRepository, createDungeonRepository } from '../src/repository/dungeonRepository';
import { DungeonPersistenceError } from '../src/repository/dungeonPersistence';
import { buildExportEnvelope, parseDungeonJson } from '../src/utils/exportImport';
import { createDungeonDocument, createPlacedRoom } from '../src/model/dungeonFactory';
import { DEFAULT_PIECES } from '../src/model/pieceLibrary';

beforeEach(async () => {
  for (const table of db.tables) await table.clear();
});
after(async () => { await db.delete(); });

test('AUDIT-001: stale editor B cannot erase the room move saved by editor A', async () => {
  const original = createDungeonDocument({ id: 'lost-update-regression' });
  original.rooms.push(createPlacedRoom(DEFAULT_PIECES[0], { x: 0, y: 0 }, [], 0, 'room'));
  await dungeonRepository.save(original);
  const a = await dungeonRepository.loadVersioned(original.id);
  const b = await dungeonRepository.loadVersioned(original.id);
  assert.ok(a && b);
  a.document.rooms[0].position.x = 10;
  const saved = await dungeonRepository.saveMainEditorSnapshot(a.document, a.revision);
  b.document.name = 'Editor B';
  await assert.rejects(dungeonRepository.saveMainEditorSnapshot(b.document, b.revision), { kind: 'conflict' });
  assert.equal((await dungeonRepository.load(original.id))?.rooms[0].position.x, 10);
  assert.equal((await dungeonRepository.loadVersioned(original.id))?.revision, saved.revision);
});

test('two connections initialize one revision and only one simultaneous writer commits', async () => {
  const second = new DungeonDB(db.name);
  try {
    const other = createDungeonRepository(second);
    const original = createDungeonDocument({ id: 'parallel' });
    await db.dungeons.add(original); // v7 row without metadata.
    const [a, b] = await Promise.all([dungeonRepository.loadVersioned(original.id), other.loadVersioned(original.id)]);
    assert.ok(a && b);
    assert.equal(a.revision, b.revision);
    assert.deepEqual(await db.dungeons.get(original.id), original);
    const results = await Promise.allSettled([
      dungeonRepository.save({ ...a.document, name: 'A' }, a.revision),
      other.save({ ...b.document, name: 'B' }, b.revision),
    ]);
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
    const failed = results.find(r => r.status === 'rejected');
    assert.ok(failed?.status === 'rejected');
    assert.ok(failed.reason instanceof DungeonPersistenceError);
    assert.equal(failed.reason.kind, 'conflict');
    assert.notEqual((await other.loadVersioned(original.id))?.revision, a.revision);
  } finally { second.close(); }
});

test('different documents save independently; create-only, missing and stale guards cannot upsert', async () => {
  const a = await dungeonRepository.save(createDungeonDocument({ id: 'a' }));
  const b = await dungeonRepository.save(createDungeonDocument({ id: 'b' }));
  await Promise.all([dungeonRepository.save(a.document, a.revision), dungeonRepository.save(b.document, b.revision)]);
  await assert.rejects(dungeonRepository.save(a.document), { kind: 'conflict' });
  await assert.rejects(dungeonRepository.saveMainEditorSnapshot(a.document), { kind: 'conflict' });
  await assert.rejects(dungeonRepository.save({ ...a.document, id: 'missing' }, a.revision), { kind: 'not-found' });
  assert.equal(await dungeonRepository.load('missing'), undefined);
  assert.equal(await dungeonRepository.loadVersioned('missing'), undefined);
  await assert.rejects(dungeonRepository.saveMarkdown(a.document.id, 'no token', a.document.updatedAt, ''), { kind: 'conflict' });
  await assert.rejects(dungeonRepository.delete(a.document.id, ''), { kind: 'conflict' });
});

test('partial Markdown save rejects stale whole/partial revisions and preserves all other fields', async () => {
  const original = createDungeonDocument({ id: 'markdown' });
  original.rooms.push(createPlacedRoom(DEFAULT_PIECES[0], { x: 0, y: 0 }, [], 0, 'room'));
  const base = await dungeonRepository.save(original);
  const moved = structuredClone(base.document);
  moved.rooms[0].position.x = 12;
  const first = await dungeonRepository.saveMainEditorSnapshot(moved, base.revision);
  await assert.rejects(dungeonRepository.saveMarkdown(original.id, '# local', original.updatedAt, base.revision), { kind: 'conflict' });
  assert.deepEqual(await dungeonRepository.load(original.id), first.document);
  const second = await dungeonRepository.saveMarkdown(original.id, '# saved', original.updatedAt, first.revision);
  assert.deepEqual(second.document.rooms, moved.rooms);
  await assert.rejects(dungeonRepository.saveMarkdown(original.id, '# competing', original.updatedAt, first.revision), { kind: 'conflict' });
  await assert.rejects(dungeonRepository.saveMainEditorSnapshot(moved, first.revision), { kind: 'conflict' });
  assert.equal((await dungeonRepository.load(original.id))?.markdown, '# saved');
});

test('delete, stale delete and delete/recreate never resurrect old content or accept an ABA token', async () => {
  const base = await dungeonRepository.save(createDungeonDocument({ id: 'aba' }));
  const newer = await dungeonRepository.save({ ...base.document, name: 'new' }, base.revision);
  await assert.rejects(dungeonRepository.delete('aba', base.revision), { kind: 'conflict' });
  await dungeonRepository.delete('aba', newer.revision);
  assert.equal(await dungeonRepository.load('aba'), undefined);
  await assert.rejects(dungeonRepository.saveMainEditorSnapshot(base.document, newer.revision), { kind: 'not-found' });
  await assert.rejects(dungeonRepository.saveMarkdown('aba', '# lost', base.document.updatedAt, newer.revision), { kind: 'not-found' });
  const recreated = await dungeonRepository.save({ ...base.document, name: 'recreated' });
  assert.notEqual(recreated.revision, base.revision);
  await assert.rejects(dungeonRepository.save(base.document, base.revision), { kind: 'conflict' });
  assert.equal((await dungeonRepository.load('aba'))?.name, 'recreated');
});

test('transaction abort rolls back document and revision and emits no notification', async () => {
  const notices: unknown[] = [];
  const repository = createDungeonRepository(db, event => { notices.push(event); });
  const base = await repository.save(createDungeonDocument({ id: 'abort' }));
  notices.length = 0;
  await assert.rejects(db.transaction('rw', db.dungeons, db.dungeonRevisions, async () => {
    await repository.save({ ...base.document, name: 'must roll back' }, base.revision);
    Dexie.currentTransaction.abort();
  }));
  assert.deepEqual(await repository.loadVersioned('abort'), base);
  assert.deepEqual(notices, []);
});

for (const name of ['QuotaExceededError', 'DataCloneError', 'UnknownError']) {
  test(`storage ${name} remains distinct from conflict and rolls back revision`, async () => {
    const base = await dungeonRepository.save(createDungeonDocument({ id: name }));
    const failure = () => { throw new DOMException('storage failure', name); };
    db.dungeons.hook('updating', failure);
    try {
      await assert.rejects(dungeonRepository.save({ ...base.document, name: 'failed' }, base.revision), error => {
        assert.ok(error instanceof Error);
        assert.ok(!(error instanceof DungeonPersistenceError));
        return true;
      });
    } finally { db.dungeons.hook('updating').unsubscribe(failure); }
    assert.deepEqual(await dungeonRepository.loadVersioned(name), base);
  });
}

test('batch creation is atomic, import/export excludes metadata, generated Apply remains idempotent', async () => {
  const a = createDungeonDocument({ id: 'existing' });
  const base = await dungeonRepository.save(a);
  const b = createDungeonDocument({ id: 'batch' });
  await assert.rejects(dungeonRepository.saveAll([b, a]), { kind: 'conflict' });
  assert.equal(await dungeonRepository.load('batch'), undefined);
  assert.equal(await db.dungeonRevisions.get('batch'), undefined);
  const portable = buildExportEnvelope(a);
  assert.doesNotMatch(JSON.stringify(portable), /revision/i);
  const imported = parseDungeonJson(JSON.stringify(portable)).dungeon;
  await assert.rejects(dungeonRepository.save(imported), { kind: 'conflict' });
  assert.equal(await dungeonRepository.createGenerated(a), 'already-applied');
  assert.equal((await dungeonRepository.loadVersioned(a.id))?.revision, base.revision);
  assert.equal(await dungeonRepository.createGenerated({ ...a, name: 'collision' }), 'conflict');
  const repository = createDungeonRepository(db, () => { throw Error('notification unavailable'); });
  await repository.save(b);
  assert.deepEqual(await repository.load(b.id), b);
  await repository.saveAll([createDungeonDocument({ id: 'batch-one' }), createDungeonDocument({ id: 'batch-two' })]);
  assert.ok((await repository.loadVersioned('batch-one'))?.revision);
  assert.ok((await repository.loadVersioned('batch-two'))?.revision);
});
