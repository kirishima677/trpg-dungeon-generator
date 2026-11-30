import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { JSDOM } from 'jsdom';
import { createDungeonDocument, createPlacedRoom } from '../src/model/dungeonFactory';
import { DEFAULT_PIECES } from '../src/model/pieceLibrary';

const dom = new JSDOM('<div></div>', { url: 'http://localhost/' });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true });
class Channel {
  static instances = new Set<Channel>();
  static messages: unknown[] = [];
  name: string;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  constructor(name: string) { this.name = name; Channel.instances.add(this); }
  postMessage(data: unknown) {
    if (this.name === 'trpg-dungeon-generator-persistence-v1') Channel.messages.push(data);
    for (const channel of Channel.instances) if (channel !== this && channel.name === this.name) channel.onmessage?.({ data });
  }
  close() { Channel.instances.delete(this); }
}
Object.assign(globalThis, { BroadcastChannel: Channel });
const { act, createElement } = await import('react');
const { createRoot } = await import('react-dom/client');
const { db } = await import('../src/db/db');
const { dungeonRepository } = await import('../src/repository/dungeonRepository');
const { useDungeonStore } = await import('../src/store');
const { mainEditingSession } = await import('../src/editor/mainPersistence');
const { MenuBar } = await import('../src/components/ui/MenuBar');
let confirmAnswer = false;
dom.window.confirm = () => confirmAnswer;
beforeEach(async () => {
  for (const table of db.tables) await table.clear();
  confirmAnswer = false;
  Channel.messages = [];
});
after(async () => { await db.delete(); dom.window.close(); });
async function seed() {
  const draft = createDungeonDocument({ id: 'save-ui', name: 'base' });
  draft.rooms.push(createPlacedRoom(DEFAULT_PIECES[0], { x: 0, y: 0 }, [], 0, 'room'));
  const saved = await dungeonRepository.save(draft);
  useDungeonStore.getState().setDungeon(saved.document, saved.revision);
  return saved;
}
function button(label: string) {
  const value = [...document.querySelectorAll('button')].find(node => node.textContent === label);
  assert.ok(value, label); return value;
}
async function click(label: string) { await act(async () => { button(label).click(); }); }
async function settle(predicate: () => boolean) {
  for (let i = 0; i < 100 && !predicate(); i++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 2)); });
  assert.ok(predicate());
}
async function mount() {
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  await act(async () => { root.render(createElement(MenuBar)); });
  return async () => { await act(async () => { root.unmount(); }); container.remove(); };
}

test('conflict UI preserves local document/history, previews remote without discarding, and confirms reload', async () => {
  const base = await seed(), close = await mount();
  try {
    await act(async () => { useDungeonStore.getState().moveRoom('room', { x: 5, y: 0 }); });
    const before = useDungeonStore.getState();
    const remote = structuredClone(base.document); remote.rooms[0].position.x = 10;
    await act(async () => { await dungeonRepository.save(remote, base.revision); });
    await click('保存');
    await settle(() => mainEditingSession.getSnapshot().status === 'conflict');
    assert.equal(useDungeonStore.getState().dungeon, before.dungeon);
    assert.equal(useDungeonStore.getState().undoStack, before.undoStack);
    assert.equal(mainEditingSession.getSnapshot().dirty, true);
    assert.equal((await dungeonRepository.load(remote.id))?.rooms[0].position.x, 10);
    assert.match(document.body.textContent, /保存競合・編集を保持/);
    assert.doesNotMatch(document.body.textContent, /保存しました ✓/);
    await click('最新の保存内容を確認');
    await settle(() => !!document.querySelector('[aria-label="最新の保存内容"]'));
    await click('確認を閉じて編集を保持');
    assert.equal(useDungeonStore.getState().dungeon, before.dungeon);
    await click('最新を再読込');
    assert.equal(useDungeonStore.getState().dungeon, before.dungeon);
    confirmAnswer = true;
    await click('最新を再読込');
    await settle(() => mainEditingSession.getSnapshot().status === 'clean');
    assert.equal(useDungeonStore.getState().dungeon.rooms[0].position.x, 10);
  } finally { await close(); }
  assert.equal([...Channel.instances].filter(channel => channel.name === 'trpg-dungeon-generator-persistence-v1').length, 0);
  for (const message of Channel.messages) {
    assert.ok(typeof message === 'object' && message !== null);
    assert.deepEqual(Object.keys(message).sort(), ['dungeonId', 'revision', 'type']);
  }
});

test('a real store edit during saving stays dirty and the next save uses the returned revision', async () => {
  await seed(); const close = await mount();
  const original = dungeonRepository.saveMainEditorSnapshot;
  let release!: () => void;
  const barrier = new Promise<void>(resolve => { release = resolve; });
  dungeonRepository.saveMainEditorSnapshot = async (...args) => { await barrier; return original(...args); };
  try {
    await act(async () => { useDungeonStore.getState().moveRoom('room', { x: 1, y: 0 }); });
    await click('保存');
    await settle(() => mainEditingSession.getSnapshot().status === 'saving');
    await act(async () => { useDungeonStore.getState().moveRoom('room', { x: 2, y: 0 }); });
    await act(async () => { release(); await barrier; });
    await settle(() => mainEditingSession.getSnapshot().status === 'dirty');
    assert.equal(useDungeonStore.getState().dungeon.rooms[0].position.x, 2);
    assert.equal((await dungeonRepository.load('save-ui'))?.rooms[0].position.x, 1);
    dungeonRepository.saveMainEditorSnapshot = original;
    await click('保存');
    await settle(() => mainEditingSession.getSnapshot().status === 'clean');
    assert.equal((await dungeonRepository.load('save-ui'))?.rooms[0].position.x, 2);
  } finally { dungeonRepository.saveMainEditorSnapshot = original; release(); await close(); }
});

test('storage errors retain dirty edits, explicit retry works, and deleted drafts can be saved under a new ID', async () => {
  const base = await seed(), close = await mount();
  const fail = () => { throw new DOMException('保存容量が不足しています。', 'QuotaExceededError'); };
  try {
    await act(async () => { useDungeonStore.getState().moveRoom('room', { x: 4, y: 0 }); });
    db.dungeons.hook('updating', fail);
    await click('保存');
    await settle(() => mainEditingSession.getSnapshot().status === 'failed');
    assert.equal(mainEditingSession.getSnapshot().dirty, true);
    assert.equal(mainEditingSession.getSnapshot().revision, base.revision);
    db.dungeons.hook('updating').unsubscribe(fail);
    await click('保存');
    await settle(() => mainEditingSession.getSnapshot().status === 'clean');
    const latest = await dungeonRepository.loadVersioned(base.document.id);
    assert.ok(latest);
    await act(async () => { await dungeonRepository.delete(latest.document.id, latest.revision); });
    await act(async () => { useDungeonStore.getState().moveRoom('room', { x: 7, y: 0 }); });
    await click('保存');
    await settle(() => mainEditingSession.getSnapshot().status === 'deleted');
    assert.equal(await dungeonRepository.load(base.document.id), undefined);
    await click('編集を別ダンジョンとして保存');
    await settle(() => mainEditingSession.getSnapshot().status === 'clean');
    const copy = useDungeonStore.getState().dungeon;
    assert.notEqual(copy.id, base.document.id);
    assert.equal(copy.rooms[0].position.x, 7);
    assert.equal(await dungeonRepository.load(base.document.id), undefined);
    assert.equal((await dungeonRepository.load(copy.id))?.rooms[0].position.x, 7);
  } finally { db.dungeons.hook('updating').unsubscribe(fail); await close(); }
});

test('beforeunload protects dirty edits and a delayed reload never discards edits made after confirmation', async () => {
  const base = await seed(), close = await mount();
  const original = dungeonRepository.loadVersioned;
  let release!: () => void;
  const barrier = new Promise<void>(resolve => { release = resolve; });
  try {
    await act(async () => { useDungeonStore.getState().moveRoom('room', { x: 1, y: 0 }); });
    const event = new dom.window.Event('beforeunload', { cancelable: true });
    dom.window.dispatchEvent(event);
    assert.equal(event.defaultPrevented, true);
    await act(async () => { await dungeonRepository.save({ ...base.document, name: 'remote' }, base.revision); });
    await click('保存');
    await settle(() => mainEditingSession.getSnapshot().status === 'conflict');
    confirmAnswer = true;
    dungeonRepository.loadVersioned = async (...args) => { await barrier; return original(...args); };
    await click('最新を再読込');
    await act(async () => { useDungeonStore.getState().moveRoom('room', { x: 9, y: 0 }); });
    await act(async () => { release(); await barrier; });
    await settle(() => (document.body.textContent).includes('読込中に編集されたため'));
    assert.equal(useDungeonStore.getState().dungeon.rooms[0].position.x, 9);
    assert.equal(mainEditingSession.getSnapshot().status, 'conflict');
  } finally { dungeonRepository.loadVersioned = original; release(); await close(); }
});

test('a browser that refuses BroadcastChannel still inspects on focus and rejects stale saves', async () => {
  const base = await seed();
  class ForbiddenChannel { constructor() { throw new DOMException('forbidden', 'SecurityError'); } }
  Object.assign(globalThis, { BroadcastChannel: ForbiddenChannel });
  let close: (() => Promise<void>) | undefined;
  try {
    close = await mount();
    await act(async () => { useDungeonStore.getState().moveRoom('room', { x: 3, y: 0 }); });
    await act(async () => { await dungeonRepository.save({ ...base.document, name: 'silent update' }, base.revision); });
    await act(async () => { dom.window.dispatchEvent(new dom.window.Event('focus')); });
    await settle(() => mainEditingSession.getSnapshot().externalChange);
    assert.equal(useDungeonStore.getState().dungeon.rooms[0].position.x, 3);
    await click('保存');
    await settle(() => mainEditingSession.getSnapshot().status === 'conflict');
  } finally { await close?.(); Object.assign(globalThis, { BroadcastChannel: Channel }); }
});
