import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DungeonDB } from '../../src/db/db';
import { createDungeonRepository } from '../../src/repository/dungeonRepository';
import { DungeonPersistenceError } from '../../src/repository/dungeonPersistence';
import type { DungeonDocumentInput } from '../../src/model/normalizeDungeon';
import { generateDungeonCandidate } from '../../src/application/generation';
import { integratedFixture, integratedTime } from './integratedGenerationFixture';

const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export async function characterizeMainEditorPersistence() {
  const { candidate } = await integratedFixture('castle', 'application-characterization');
  const base = candidate.document;
  assert.ok(base.rooms.some(room => room.roomTheme));
  assert.ok(base.entities.some(entity => entity.factionId && entity.origin?.type === 'encounter'));
  const samples: { id: string; change: (value: DungeonDocumentInput) => void; revision?: 'stale' | 'missing' }[] = [
    { id: 'current-markdown-preserved', change(value) { value.name = 'edited'; value.markdown = 'LOCAL MAIN TEXT'; } },
    { id: 'legacy-omitted-collections', change(value) { value.version = '1.3.0'; delete value.entities; delete value.encounters; delete value.factions; delete value.factionRelations; delete value.roomFactionAssignments; } },
    { id: 'legacy-entity-metadata', change(value) { value.version = '1.3.0'; for (const entity of value.entities ?? []) { delete entity.factionId; delete entity.origin; } } },
    { id: 'legacy-room-theme', change(value) { value.version = '1.3.0'; for (const room of value.rooms) delete room.roomTheme; } },
    { id: 'current-clear-collections', change(value) { value.entities = []; value.encounters = []; value.factions = []; value.factionRelations = []; value.roomFactionAssignments = []; } },
    { id: 'legacy-explicit-empty', change(value) { value.version = '1.3.0'; value.entities = []; value.encounters = []; value.factions = []; value.factionRelations = []; value.roomFactionAssignments = []; } },
    { id: 'invalid-markdown-before-preserve', change(value) { Reflect.set(value, 'markdown', 42); } },
    { id: 'empty-name-normalization', change(value) { value.name = ''; } },
    { id: 'stale-before-invalid-markdown', change(value) { Reflect.set(value, 'markdown', 42); }, revision: 'stale' },
    { id: 'missing-before-invalid-markdown', change(value) { value.id = 'missing-document'; Reflect.set(value, 'markdown', 42); }, revision: 'missing' },
  ];
  const database = new DungeonDB('application-refactor-characterization');
  const output = [];
  try {
    for (const sample of samples) {
      await database.dungeons.clear();
      await database.dungeonRevisions.clear();
      const notices: { id: string; deletion: boolean }[] = [];
      const repository = createDungeonRepository(database, event => { notices.push({ id: event.dungeonId, deletion: event.revision === null }); });
      const saved = await repository.save(base);
      notices.length = 0;
      const input: DungeonDocumentInput = structuredClone(base);
      sample.change(input);
      const before = structuredClone(input);
      let outcome;
      try {
        const result = await repository.saveMainEditorSnapshot(input, sample.revision ? 'different-revision' : saved.revision);
        assert.notEqual(result.revision, saved.revision);
        outcome = { status: 'saved', documentHash: digest(result.document) };
      } catch (error) {
        assert.ok(error instanceof Error);
        outcome = { status: 'rejected', name: error.name, message: error.message, kind: error instanceof DungeonPersistenceError ? error.kind : null };
      }
      const persisted = await repository.loadVersioned(base.id);
      assert.ok(persisted);
      assert.deepEqual(input, before, sample.id + ': input changed');
      output.push({ id: sample.id, outcome, storedHash: digest(persisted.document), revisionChanged: persisted.revision !== saved.revision, notices });
    }
  } finally { await database.delete(); }
  return output;
}

export async function characterizeAssemblyReporting() {
  const { context } = await integratedFixture('empty', 'report-seed');
  const output = [];
  for (const id of ['success', 'invalid-clock', 'id-factory-failure', 'cancel-assembly', 'cancel-validation', 'timing-observer-failure'] as const) {
    const controller = new AbortController();
    const timings: string[] = [];
    const events: { stage: string; phase: string; work: number }[] = [];
    const result = await generateDungeonCandidate(context.recipe, {
      documentName: 'report-characterization',
      signal: controller.signal,
      clock: () => id === 'invalid-clock' ? 'bad-clock' : integratedTime,
      idFactory: (kind, key) => {
        if (id === 'id-factory-failure') throw Error('id factory unavailable');
        return `report-${kind}-${Buffer.from(key).toString('hex').slice(0, 85)}`;
      },
      onProgress(event) {
        events.push({ stage: event.stage, phase: event.phase, work: event.workUnits });
        if (event.phase === 'started' && ((id === 'cancel-assembly' && event.stage === 'document-assembly') || (id === 'cancel-validation' && event.stage === 'document-validation'))) controller.abort();
      },
      onTiming(phase) {
        timings.push(phase);
        if (id === 'timing-observer-failure') throw Error('measurement unavailable');
      },
    });
    const report = result.status === 'success' ? result.candidate.report : result.report;
    if (id === 'cancel-validation') assert.equal(report.stages.at(-1)?.stage, 'document-validation');
    if (id === 'cancel-assembly') assert.equal(report.stages.at(-1)?.stage, 'document-assembly');
    output.push({ id, status: result.status, reportHash: digest(report), documentHash: result.status === 'success' ? digest(result.candidate.document) : null, budget: report.budget, finalStages: report.stages.slice(-2), diagnostics: report.diagnostics, timings, events });
  }
  return output;
}
