import { test } from 'node:test';
import assert from 'node:assert/strict';
import { characterizePreflight, characterizeEncounterValidation } from './fixtures/domainRefactorCases';
import { domainCharacterization } from './fixtures/domainRefactorCharacterization';

test('preflight preserves complete candidates, diagnostic order, definition references and input immutability across 20 characterized inputs', () => {
  assert.deepEqual(characterizePreflight(), domainCharacterization.preflight);
});

test('independent Encounter/Entity validation preserves first errors, Work traces, cancellation and size limits across 30 characterized inputs', async () => {
  const actual = await characterizeEncounterValidation();
  assert.deepEqual(actual, domainCharacterization.validator);
  for (const id of ['valid', 'normalized-order']) assert.deepEqual(actual.find(row => row.id === id)?.outcome, { kind: 'returned', issue: null });
  assert.equal(actual.find(row => row.id === 'budget-zero')?.metrics.workUnits, 0);
  assert.equal(actual.find(row => row.id === 'faction-first-error')?.outcome.issue?.code, 'ENCOUNTER_FACTION_IDENTITY_MISMATCH');
});
