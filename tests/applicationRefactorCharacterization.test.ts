import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { characterizeMainEditorPersistence, characterizeAssemblyReporting } from './fixtures/applicationRefactorCases';
import { applicationCharacterization } from './fixtures/applicationRefactorCharacterization';

test('main-editor adapter preserves legacy metadata, empty/omitted fields, Markdown validation and CAS first-error order across 10 cases', async () => {
  assert.deepEqual(await characterizeMainEditorPersistence(), applicationCharacterization.repository);
});

test('application assembly reporting preserves success, failures, cancellation phases, Work and observer isolation across 6 cases', async () => {
  assert.deepEqual(await characterizeAssemblyReporting(), applicationCharacterization.assembly);
});
