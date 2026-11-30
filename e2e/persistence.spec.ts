import { test, expect, type Page } from '@playwright/test';
import { createDungeonDocument, createPlacedRoom } from '../src/model/dungeonFactory';
import { DEFAULT_PIECES } from '../src/model/pieceLibrary';
import { buildExportEnvelope } from '../src/utils/exportImport';

function fixture() {
  const document = createDungeonDocument({ id: 'e2e-concurrent', name: 'initial', createdAt: '2026-12-01T00:00:00.000Z' });
  document.rooms.push(createPlacedRoom(DEFAULT_PIECES[0], { x: 0, y: 0 }, [], 0, 'e2e-room'));
  document.markdown = '# Base scenario';
  return document;
}
async function seed(page: Page) {
  await page.goto('/');
  page.once('dialog', dialog => { void dialog.accept(); });
  await page.locator('input[type="file"][accept=".json"]').setInputFiles({
    name: 'fixture.dungeon.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(buildExportEnvelope(fixture()))),
  });
  await expect(page.getByLabel('ダンジョン名')).toHaveValue('initial');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByLabel('保存状態').getByRole('status')).toHaveText('保存済み');
}
async function editMarkdown(page: Page, text: string) {
  await page.locator('.CodeMirror').click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.insertText(text);
  await expect(page.locator('.CodeMirror-code')).toContainText(text);
}

test('real IndexedDB: stale tab conflicts even without notifications; local edits, preview, confirmed reload and copy survive', async ({ page, context }) => {
  await context.addInitScript(() => {
    const Original = window.BroadcastChannel;
    window.BroadcastChannel = class extends Original {
      postMessage(value: unknown) {
        if (this.name !== 'trpg-dungeon-generator-persistence-v1') super.postMessage(value);
      }
    };
  });
  await seed(page);
  const second = await context.newPage();
  await second.goto('/?dungeonId=e2e-concurrent');
  await expect(second.getByLabel('ダンジョン名')).toHaveValue('initial');
  await second.getByLabel('ダンジョン名').fill('B local draft');
  await page.getByLabel('ダンジョン名').fill('A committed');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByLabel('保存状態').getByRole('status')).toHaveText('保存済み');
  await second.getByRole('button', { name: '保存', exact: true }).click();
  await expect(second.getByLabel('保存状態').getByRole('status')).toHaveText('保存競合・編集を保持');
  await expect(second.getByLabel('ダンジョン名')).toHaveValue('B local draft');
  await expect(second.getByRole('button', { name: '保存', exact: true })).toBeDisabled();
  await second.getByRole('button', { name: '最新の保存内容を確認' }).click();
  await expect(second.getByRole('dialog', { name: '最新の保存内容' })).toContainText('A committed');
  await second.getByRole('button', { name: '確認を閉じて編集を保持' }).click();
  second.once('dialog', dialog => { void dialog.dismiss(); });
  await second.getByRole('button', { name: '最新を再読込' }).click();
  await expect(second.getByLabel('ダンジョン名')).toHaveValue('B local draft');
  await second.getByRole('button', { name: '編集を別ダンジョンとして保存' }).click();
  await expect(second.getByLabel('保存状態').getByRole('status')).toHaveText('保存済み');
  await expect(second.getByLabel('ダンジョン名')).toHaveValue('B local draft（編集コピー）');
  expect(new URL(second.url()).searchParams.get('dungeonId')).not.toBe('e2e-concurrent');
  await second.reload();
  await expect(second.getByLabel('ダンジョン名')).toHaveValue('B local draft（編集コピー）');
  const third = await context.newPage();
  await third.goto('/?dungeonId=e2e-concurrent');
  await expect(third.getByLabel('ダンジョン名')).toHaveValue('A committed');
  await page.getByLabel('ダンジョン名').fill('uncommitted A');
  await third.getByLabel('ダンジョン名').fill('C committed');
  await third.getByRole('button', { name: '保存', exact: true }).click();
  await expect(third.getByLabel('保存状態').getByRole('status')).toHaveText('保存済み');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByLabel('保存状態').getByRole('status')).toHaveText('保存競合・編集を保持');
  page.once('dialog', dialog => { void dialog.accept(); });
  await page.getByRole('button', { name: '最新を再読込' }).click();
  await expect(page.getByLabel('ダンジョン名')).toHaveValue('C committed');
  await expect(page.getByLabel('保存状態').getByRole('status')).toHaveText('保存済み');
});

test('actual Markdown popup: autosave conflicts retain text, stop retry, reload explicitly, and protect subsequent Markdown against main saves', async ({ page, context }) => {
  await seed(page);
  const popupPromise = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Markdown', exact: true }).click();
  const markdown = await popupPromise;
  await expect(markdown.locator('.CodeMirror-code')).toContainText('# Base scenario');
  await page.getByLabel('ダンジョン名').fill('Structure committed');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByLabel('保存状態').getByRole('status')).toHaveText('保存済み');
  await editMarkdown(markdown, '# My unsaved text');
  await expect(markdown.getByLabel('保存状態').getByRole('status')).toHaveText('保存競合・編集を保持');
  await expect(markdown.locator('.CodeMirror-code')).toContainText('# My unsaved text');
  await expect(markdown.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await markdown.clock.install();
  await editMarkdown(markdown, '# More local text');
  await markdown.clock.fastForward(5000);
  await expect(markdown.getByLabel('保存状態').getByRole('status')).toHaveText('保存競合・編集を保持');
  const reader = await context.newPage();
  await reader.goto('/?markdownEditor=1&dungeonId=e2e-concurrent');
  await expect(reader.locator('.CodeMirror-code')).toContainText('# Base scenario');
  markdown.once('dialog', dialog => { void dialog.dismiss(); });
  await markdown.getByRole('button', { name: '最新を再読込' }).click();
  await expect(markdown.locator('.CodeMirror-code')).toContainText('# More local text');
  markdown.once('dialog', dialog => { void dialog.accept(); });
  await markdown.getByRole('button', { name: '最新を再読込' }).click();
  await expect(markdown.locator('.CodeMirror-code')).toContainText('# Base scenario');
  await editMarkdown(markdown, '# New saved text');
  await markdown.clock.runFor(1200);
  await expect(markdown.getByLabel('保存状態').getByRole('status')).toHaveText('保存済み');
  await editMarkdown(reader, '# Competing text');
  await expect(reader.getByLabel('保存状態').getByRole('status')).toHaveText('保存競合・編集を保持');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByLabel('保存状態').getByRole('status')).toHaveText('保存競合・編集を保持');
  const verified = await context.newPage();
  await verified.goto('/?markdownEditor=1&dungeonId=e2e-concurrent');
  await expect(verified.locator('.CodeMirror-code')).toContainText('# New saved text');
});

test('browser v7 migration preserves Markdown/rooms, retires the old store and initializes revision on read', async ({ page }) => {
  await page.addInitScript(document => {
    const request = indexedDB.open('TRPGDungeonDB', 70);
    request.onupgradeneeded = () => {
      const database = request.result;
      for (const name of ['dungeons', 'pieceLibrary', 'settings', 'contentDefinitions', 'dungeonThemes', 'roomThemes', 'factionDefinitions', 'encounterTemplates', 'generationProfiles']) {
        database.createObjectStore(name, { keyPath: name === 'settings' ? 'key' : 'id' });
      }
      request.transaction?.objectStore('dungeons').add(document);
    };
    request.onsuccess = () => { request.result.close(); };
    request.onerror = () => { /* A later navigation is already on v8. */ };
  }, fixture());
  await page.goto('/?dungeonId=e2e-concurrent');
  await expect(page.getByLabel('ダンジョン名')).toHaveValue('initial');
  const persisted = await page.evaluate(async () => new Promise<{ stores: string[]; document: unknown; revisions: number }>((resolve, reject) => {
    const request = indexedDB.open('TRPGDungeonDB');
    request.onerror = () => { reject(request.error); };
    request.onsuccess = () => {
      const database = request.result;
      const transaction = database.transaction(['dungeonDocuments', 'dungeonRevisions'], 'readonly');
      const getDocument = transaction.objectStore('dungeonDocuments').get('e2e-concurrent');
      const count = transaction.objectStore('dungeonRevisions').count();
      let document: unknown, revisions = 0;
      getDocument.onsuccess = () => { document = getDocument.result; };
      count.onsuccess = () => { revisions = count.result; };
      transaction.oncomplete = () => { resolve({ stores: [...database.objectStoreNames], document, revisions }); database.close(); };
      transaction.onabort = () => { reject(transaction.error); database.close(); };
    };
  }));
  expect(persisted.stores).toContain('dungeonDocuments');
  expect(persisted.stores).toContain('dungeonRevisions');
  expect(persisted.stores).not.toContain('dungeons');
  expect(persisted.document).toEqual(fixture());
  expect(persisted.revisions).toBe(1);
  await page.getByLabel('ダンジョン名').fill('Migrated edit');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByLabel('保存状態').getByRole('status')).toHaveText('保存済み');
});
