import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEditingSession } from '../src/application/persistence/editingSession';
import { DungeonPersistenceError } from '../src/repository/dungeonPersistence';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

test('single-flight saving retains additional edits, advances only their base, and saves the next draft', async () => {
  const pending = deferred<{ draft: string; revision: string }>();
  const calls: { draft: string; revision: string | null }[] = [];
  const session = createEditingSession('base', 'r1', (draft, revision) => {
    calls.push({ draft, revision }); return pending.promise;
  });
  session.edit('A');
  const first = session.save(), same = session.save();
  assert.equal(first, same);
  await Promise.resolve();
  session.edit('A+B');
  pending.resolve({ draft: 'A', revision: 'r2' });
  await first;
  assert.equal(session.getSnapshot().draft, 'A+B');
  assert.equal(session.getSnapshot().dirty, true);
  assert.equal(session.getSnapshot().status, 'dirty');
  assert.equal(session.getSnapshot().revision, 'r2');
  assert.deepEqual(calls, [{ draft: 'A', revision: 'r1' }]);
  await session.save();
  assert.deepEqual(calls[1], { draft: 'A+B', revision: 'r2' });
});

test('old save completion cannot rewind a different or reopened same-ID editing session', async () => {
  const pending = deferred<{ draft: string; revision: string }>();
  const session = createEditingSession('base', 'r1', () => pending.promise);
  session.edit('local');
  const saving = session.save();
  await Promise.resolve();
  session.open('reloaded', 'r9');
  session.edit('new session draft');
  pending.resolve({ draft: 'local', revision: 'r2' });
  await saving;
  assert.equal(session.getSnapshot().draft, 'new session draft');
  assert.equal(session.getSnapshot().revision, 'r9');
  assert.equal(session.getSnapshot().dirty, true);
});

for (const kind of ['conflict', 'not-found'] as const) {
  test(`${kind} preserves local text and original revision and stops automatic/explicit blind retry`, async () => {
    let calls = 0;
    const session = createEditingSession('base', 'r1', () => {
      calls++; return Promise.reject(new DungeonPersistenceError(kind));
    });
    session.edit('uncommitted');
    session.observeRevision('r2');
    await assert.rejects(session.save(), { kind });
    assert.equal(session.getSnapshot().draft, 'uncommitted');
    assert.equal(session.getSnapshot().revision, 'r1');
    assert.equal(session.getSnapshot().dirty, true);
    session.edit('more local editing');
    await assert.rejects(session.save(), { kind });
    assert.equal(calls, 1);
    assert.equal(session.getSnapshot().status, kind === 'conflict' ? 'conflict' : 'deleted');
    session.open('explicitly reloaded', 'r3');
    assert.equal(session.getSnapshot().dirty, false);
    assert.equal(session.getSnapshot().externalChange, false);
  });
}

test('storage failure retains edits and the original revision; explicit retry can recover', async () => {
  let fail = true;
  const session = createEditingSession('base', 'r1', async draft => {
    if (fail) throw new DOMException('quota full', 'QuotaExceededError');
    return { draft, revision: 'r2' };
  });
  session.edit('draft');
  await assert.rejects(session.save(), { name: 'QuotaExceededError' });
  assert.equal(session.getSnapshot().status, 'failed');
  assert.equal(session.getSnapshot().dirty, true);
  assert.equal(session.getSnapshot().revision, 'r1');
  fail = false;
  await session.save();
  assert.equal(session.getSnapshot().status, 'clean');
});

test('late failure and notification never replace current state; subscriptions release cleanly', async () => {
  const pending = deferred<{ draft: string; revision: string }>();
  const session = createEditingSession('base', 'r1', () => pending.promise);
  let notifications = 0;
  const stop = session.subscribe(() => { notifications++; });
  session.edit('base');
  assert.equal(notifications, 0);
  const saving = session.save();
  session.open('new', 'r9');
  const snapshot = session.getSnapshot();
  pending.reject(Error('late storage failure'));
  await assert.rejects(saving);
  assert.equal(session.getSnapshot(), snapshot);
  session.observeRevision('r9');
  assert.equal(session.getSnapshot(), snapshot);
  session.observeRevision(null);
  assert.equal(session.getSnapshot().draft, 'new');
  stop();
  const previous = notifications;
  session.edit('new edit');
  assert.equal(notifications, previous);
});

test('an old request finishing while a new session saves cannot clear that session single flight', async () => {
  const old = deferred<{ draft: string; revision: string }>();
  const newer = deferred<{ draft: string; revision: string }>();
  let calls = 0;
  const session = createEditingSession('base', 'r1', () => (++calls === 1 ? old.promise : newer.promise));
  const first = session.save();
  await Promise.resolve();
  session.open('reopened', 'r3');
  session.edit('new draft');
  const second = session.save();
  await Promise.resolve();
  old.resolve({ draft: 'base', revision: 'r2' });
  await first;
  assert.equal(session.getSnapshot().status, 'saving');
  assert.equal(session.save(), second);
  newer.resolve({ draft: 'new draft', revision: 'r4' });
  await second;
  assert.equal(calls, 2);
  assert.equal(session.getSnapshot().revision, 'r4');
  assert.equal(session.getSnapshot().draft, 'new draft');
});

test('an untyped storage rejection becomes a recoverable error without discarding the draft', async () => {
  const session = createEditingSession('base', 'r1', () => Promise.reject('untyped storage failure'));
  session.edit('keep me');
  await assert.rejects(session.save(), /保存に失敗/);
  assert.equal(session.getSnapshot().status, 'failed');
  assert.equal(session.getSnapshot().draft, 'keep me');
  assert.equal(session.getSnapshot().dirty, true);
});
