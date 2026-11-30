import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DungeonDB } from '../src/db/db';
import { createDungeonRepository } from '../src/repository/dungeonRepository';
import { createDungeonDocument } from '../src/model/dungeonFactory';

const legacyStores = {
  dungeons: 'id, name, updatedAt', pieceLibrary: 'id, name, shape', settings: 'key',
  contentDefinitions: 'id, kind, name, updatedAt', dungeonThemes: 'id, name, genre, category, updatedAt',
  roomThemes: 'id, name, genre, category, updatedAt', factionDefinitions: 'id, name, genre, category, updatedAt',
  encounterTemplates: 'id, name, genre, category, updatedAt', generationProfiles: 'id, name, updatedAt, *tags',
};

test('v7 upgrade atomically moves raw rows, bounds metadata initialization and fences old writers', async () => {
  const name = 'lost-update-upgrade';
  const old = new Dexie(name);
  old.version(7).stores(legacyStores);
  const documents = Array.from({ length: 20 }, (_, i) => ({
    ...createDungeonDocument({ id: `old-${i}` }), markdown: '# GM: keep exactly\n' + '本文'.repeat(i * 1000),
  }));
  documents[19].markdown += '\n' + 'large legacy text '.repeat(65536);
  await old.table('dungeons').bulkAdd(documents);
  const upgraded = new DungeonDB(name);
  let versionChanged = false;
  old.on('versionchange', () => { versionChanged = true; old.close(); });
  try {
    await upgraded.open();
    assert.equal(versionChanged, true);
    assert.equal(upgraded.tables.some(table => table.name === 'dungeons'), false);
    assert.equal(await upgraded.dungeonRevisions.count(), 0);
    const repository = createDungeonRepository(upgraded);
    for (const document of documents) assert.deepEqual(await upgraded.dungeons.get(document.id), document);
    const a = await repository.loadVersioned(documents[0].id);
    const b = await repository.loadVersioned(documents[0].id);
    assert.ok(a && b);
    assert.equal(a.revision, b.revision);
    assert.equal(await upgraded.dungeonRevisions.count(), 1);
    // Dexie 4 can repair/recreate its old store. Those writes must remain isolated from canonical v8 rows.
    await old.table('dungeons').put({ ...documents[0], name: 'obsolete writer' });
    assert.equal((await old.table<{ name: string }>('dungeons').get(documents[0].id))?.name, 'obsolete writer');
    assert.deepEqual(await repository.load(documents[0].id), documents[0]);
    upgraded.close();
    await upgraded.open();
    assert.equal((await repository.loadVersioned(documents[0].id))?.revision, a.revision);
  } finally { old.close(); await upgraded.delete(); }
});

test('upgrade blocked by an old connection proceeds only when that connection closes', async () => {
  const name = 'lost-update-blocked';
  const old = new Dexie(name);
  old.version(7).stores(legacyStores);
  await old.open();
  old.on('versionchange', () => false);
  const upgraded = new DungeonDB(name);
  let blocked = false;
  upgraded.on('blocked', () => { blocked = true; old.close(); });
  try {
    await upgraded.open();
    assert.equal(blocked, true);
    assert.equal(upgraded.verno, 8);
  } finally { old.close(); await upgraded.delete(); }
});

test('failed upgrade leaves v7 rows and schema intact, and reopening retries the complete migration', async () => {
  const name = 'lost-update-upgrade-rollback';
  const old = new Dexie(name);
  old.version(7).stores(legacyStores);
  const document = createDungeonDocument({ id: 'keep' });
  await old.table('dungeons').add(document);
  old.close();
  const broken = new DungeonDB(name);
  broken.version(8).upgrade(() => { throw Error('deliberate upgrade abort'); });
  try {
    await assert.rejects(broken.open(), /deliberate upgrade abort/);
    broken.close();
    await old.open();
    assert.deepEqual(await old.table('dungeons').get(document.id), document);
    assert.equal(old.tables.some(table => table.name === 'dungeonRevisions'), false);
    old.close();
    const recovered = new DungeonDB(name);
    try { await recovered.open(); assert.deepEqual(await recovered.dungeons.get(document.id), document); }
    finally { await recovered.delete(); }
  } finally { old.close(); broken.close(); await Dexie.delete(name); }
});

test('lazy initialization failure rolls back metadata without altering a raw legacy document', async () => {
  const database = new DungeonDB('lost-update-lazy-abort');
  const document = createDungeonDocument({ id: 'lazy' });
  const fail = () => { throw Error('metadata storage failure'); };
  try {
    await database.dungeons.add(document);
    database.dungeonRevisions.hook('creating', fail);
    const repository = createDungeonRepository(database);
    await assert.rejects(repository.loadVersioned(document.id), /metadata storage failure/);
    database.dungeonRevisions.hook('creating').unsubscribe(fail);
    assert.equal(await database.dungeonRevisions.count(), 0);
    assert.deepEqual(await database.dungeons.get(document.id), document);
    assert.ok((await repository.loadVersioned(document.id))?.revision);
  } finally { await database.delete(); }
});
