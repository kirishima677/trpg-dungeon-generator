import 'fake-indexeddb/auto';
import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../src/db/db';
import { dungeonRepository } from '../src/repository/dungeonRepository';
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
  const a = await dungeonRepository.load(original.id);
  const b = await dungeonRepository.load(original.id);
  assert.ok(a && b);
  a.rooms[0].position.x = 10;
  await dungeonRepository.saveMainEditorSnapshot(a);
  b.name = 'Editor B';
  await assert.rejects(dungeonRepository.saveMainEditorSnapshot(b));
  assert.equal((await dungeonRepository.load(original.id))?.rooms[0].position.x, 10);
});
