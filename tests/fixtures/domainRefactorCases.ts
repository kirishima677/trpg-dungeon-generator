import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { generationProfileFixture, generationSnapshotFixture } from './generationFixture';
import { roomThemeFixture } from './roomThemeFixture';
import { themeFixture } from './themeFixture';
import { encounterLineFixture, generationEntry } from './encounterGenerationFixture';
import { CONTENT_KINDS } from '../../src/model/content';
import { normalizeInputSnapshot } from '../../src/model/generation/snapshot';
import { settingsOf } from '../../src/model/generation/profile';
import { preflightGeneration } from '../../src/model/generation/preflight';
import { canonicalSerialize } from '../../src/model/generation/canonical';
import { generateEncountersAndEntities } from '../../src/model/generation/encounters';
import type { EncounterEntityPlan } from '../../src/model/generation/encounters';
import { prepareEncounterModel } from '../../src/model/generation/encounters/model';
import { EncounterRun, EncounterStop } from '../../src/model/generation/encounters/runtime';
import { validateEncounterEntitiesUsingModel } from '../../src/model/generation/encounters/validation';
import { createGenerationWorkBudget } from '../../src/model/generation/workBudget';

const hash = (value: unknown) => createHash('sha256').update(value === undefined ? '<undefined>' : canonicalSerialize(value)).digest('hex');
type Profile = ReturnType<typeof generationProfileFixture>;
type Snapshot = ReturnType<typeof generationSnapshotFixture>;
interface PreflightCase { id: string; change: (profile: Profile, snapshot: Snapshot) => void }
const roomId = roomThemeFixture().id;
const preflightCases: PreflightCase[] = [
  { id: 'default', change() {} },
  { id: 'all-unresolved-weights', change(p) {
    p.placement.pieceWeights = [{ definitionId: 'missing-piece', weight: 2 }];
    p.factions.factionWeights = [{ definitionId: 'missing-faction', weight: 2 }];
    p.encounters.encounterWeights = [{ definitionId: 'missing-encounter', weight: 2 }];
    p.contents.contentWeights = [{ definitionId: 'missing-content', weight: 2 }];
  } },
  { id: 'required-minimum', change(p) { p.roomComposition.roomThemeRules = [{ id: 'r', roomThemeId: roomId, minCount: 6, weight: 0 }]; } },
  { id: 'required-overflow', change(p) { p.roomComposition.roomThemeRules = [{ id: 'r', roomThemeId: roomId, minCount: 9, weight: 0 }]; } },
  { id: 'missing-required-and-optional', change(p) { p.roomComposition.roomThemeRules = [
    { id: 'required', roomThemeId: 'missing-required', minCount: 1, weight: 1 },
    { id: 'optional', roomThemeId: 'missing-optional', minCount: 0, weight: 1 },
  ]; } },
  { id: 'excluded-required', change(p, s) { s.dungeonThemeSnapshot = themeFixture(); s.dungeonThemeSnapshot.roomThemeSelection.mode = 'none'; p.roomComposition.roomThemeRules = [{ id: 'r', roomThemeId: roomId, minCount: 1, weight: 1 }]; } },
  { id: 'no-pieces', change(p) { p.placement.defaultPieceWeight = 0; } },
  { id: 'rotation-and-bounds', change(p, s) { p.placement.allowedRotations = [90]; const room = s.roomThemes.find(t => t.id === roomId); assert.ok(room); room.pieceConstraints = { minWidth: 6 }; p.scale.maxMapWidthCells = 3; } },
  { id: 'weight-overflow', change(p) { p.placement.defaultPieceWeight = 2 ** 32; p.roomComposition.defaultRoomThemeWeight = 2 ** 32; p.roomComposition.allowUnthemedRooms = true; p.roomComposition.unthemedRoomWeight = 2 ** 32; } },
  { id: 'optional-content-zero', change(p) { p.contents.generateOptionalContents = true; for (const kind of CONTENT_KINDS) Object.assign(p.contents.optionalContentsByKind[kind], { enabled: true, chancePerRoom: 1, defaultWeight: 0 }); } },
  { id: 'unresolved-required-content', change(_p, s) { s.contents = []; } },
  { id: 'empty-libraries', change(p, s) { s.pieces = []; s.roomThemes = []; s.factions = []; s.encounters = []; s.contents = []; p.factions.enabled = true; p.encounters.enabled = true; p.encounters.roomEncounterChance = 1; } },
  { id: 'unclaimed-forbidden', change(p) { p.factions.enabled = true; p.factions.factionCount = { min: 0, max: 0 }; p.factions.allowUnclaimedRooms = false; } },
  { id: 'factions-no-eligible-room', change(p, s) { p.factions.enabled = true; p.factions.factionCount = { min: 2, max: 3 }; s.roomThemes = []; } },
  { id: 'encounter-empty-weight', change(p) { p.encounters.enabled = true; p.encounters.roomEncounterChance = 1; p.encounters.defaultEncounterWeight = 0; p.encounters.allowRepeatedTemplates = false; p.encounters.encountersPerSelectedRoom = { min: 2, max: 2 }; } },
  { id: 'adjacency-conflict', change(p) { p.roomComposition.roomThemeRules = [{ id: 'r', roomThemeId: roomId, minCount: 1, maxCount: 1, weight: 0 }]; p.roomComposition.adjacencyRules = [
    { id: 'required', sourceRoomThemeId: roomId, targetRoomThemeId: roomId, relation: 'required' },
    { id: 'forbidden', sourceRoomThemeId: roomId, targetRoomThemeId: roomId, relation: 'forbidden' },
  ]; } },
  { id: 'missing-adjacency', change(p) { p.roomComposition.roomThemeRules = [{ id: 'r', roomThemeId: roomId, minCount: 1, weight: 1 }]; p.roomComposition.adjacencyRules = [{ id: 'a', sourceRoomThemeId: roomId, targetRoomThemeId: 'missing-target', relation: 'required' }]; } },
  { id: 'graph-degree-one', change(p) { p.scale.roomCount = { min: 4, max: 6 }; p.topology.maxRoomDegree = 1; } },
  { id: 'graph-soft-and-hard-range', change(p) { p.scale.roomCount = { min: 1, max: 6 }; p.topology.style = 'hub-and-spoke'; p.topology.maxRoomDegree = 2; p.topology.additionalConnectionCount = { min: 1, max: 20 }; } },
  { id: 'occupied-area', change(p) { p.scale.maxTotalOccupiedRoomCells = 1; } },
];

export function characterizePreflight() {
  return preflightCases.map(({ id, change }) => {
    const profile = generationProfileFixture(), draft = structuredClone(generationSnapshotFixture(profile));
    change(profile, draft);
    draft.profileSnapshot = profile;
    draft.effectiveSettings = settingsOf(profile);
    const snapshot = normalizeInputSnapshot(draft), before = hash(snapshot), result = preflightGeneration(snapshot);
    assert.equal(hash(snapshot), before, id + ': input mutation');
    assert.ok(Object.isFrozen(result) && Object.isFrozen(result.candidates.rooms), id);
    for (const room of result.candidates.rooms) {
      assert.deepEqual(Object.keys(room.contents), [...CONTENT_KINDS], id);
      for (const piece of room.pieces) assert.equal(piece.definition, snapshot.pieces.find(p => p.id === piece.definition.id));
    }
    return { id, inputHash: before, outputHash: hash(result), diagnosticOrder: result.diagnostics.map(d => ({ code: d.code, severity: d.severity, state: d.state, context: d.context ?? null })) };
  });
}

interface ValidationCase {
  id: string;
  make: (plan: EncounterEntityPlan) => unknown;
  budget?: number;
  generated?: boolean;
  cancelled?: boolean;
}
const validationCases: ValidationCase[] = [
  { id: 'valid', make: p => p },
  { id: 'normalized-order', make: p => ({ ...p, encounters: [...p.encounters].reverse(), entities: [...p.entities].reverse(), encounterDecisions: [...p.encounterDecisions].reverse(), optionalDecisions: [...p.optionalDecisions].reverse() }) },
  { id: 'faction-first-error', make: p => ({ ...p, factionIdentity: 'wrong', entities: [...p.entities, p.entities[0]] }) },
  { id: 'attempt-index', make: p => ({ ...p, execution: { ...p.execution, encounterAttemptIndex: -1 } }) },
  { id: 'duplicate-encounter', make: p => ({ ...p, encounters: [...p.encounters, p.encounters[0]] }) },
  { id: 'duplicate-entity', make: p => ({ ...p, entities: [...p.entities, p.entities[0]] }) },
  { id: 'missing-decision', make: p => ({ ...p, encounterDecisions: p.encounterDecisions.slice(1) }) },
  { id: 'missing-optional-decision', make: p => ({ ...p, optionalDecisions: p.optionalDecisions.slice(1) }) },
  { id: 'bad-template', make: p => ({ ...p, encounters: p.encounters.map((e, i) => i ? e : { ...e, encounterTemplateId: 'missing' }) }) },
  { id: 'public-encounter', make: p => ({ ...p, encounters: p.encounters.map((e, i) => i ? e : { ...e, visibility: 'public' }) }) },
  { id: 'entity-reference', make: p => ({ ...p, entities: p.entities.map((e, i) => i ? e : { ...e, contentDefinitionId: 'missing' }) }) },
  { id: 'entity-quantity', make: p => ({ ...p, entities: p.entities.map((e, i) => i ? e : { ...e, quantity: 0 }) }) },
  { id: 'entity-affiliation', make: p => ({ ...p, entities: p.entities.map((e, i) => i ? e : { ...e, factionKey: 'missing-faction' }) }) },
  { id: 'required-origin', make: p => ({ ...p, entities: p.entities.map(e => e.origin.kind === 'room-theme-required' ? { ...e, origin: { ...e.origin, requiredEntryId: 'missing' } } : e) }) },
  { id: 'encounter-origin', make: p => ({ ...p, entities: p.entities.map(e => e.origin.kind === 'encounter-entry' ? { ...e, origin: { ...e.origin, encounterEntryId: 'missing' } } : e) }) },
  { id: 'optional-origin', make: p => ({ ...p, entities: p.entities.map(e => e.origin.kind === 'optional-generated' ? { ...e, origin: { ...e.origin, slotIndex: 999 } } : e) }) },
  { id: 'unknown-origin', make: p => ({ ...p, entities: p.entities.map((e, i) => i ? e : { ...e, origin: { kind: 'unknown' } }) }) },
  { id: 'missing-required', make: p => ({ ...p, entities: p.entities.filter(e => e.origin.kind !== 'room-theme-required') }) },
  { id: 'decision-contradiction', make: p => ({ ...p, encounterDecisions: p.encounterDecisions.map(d => ({ ...d, chanceSelected: false })) }) },
  { id: 'optional-decision-contradiction', make: p => ({ ...p, optionalDecisions: p.optionalDecisions.map(d => ({ ...d, chanceSelected: false })) }) },
  { id: 'invalid-skip', make: p => { const [encounter] = p.encounters; assert.ok(encounter); return { ...p, skippedEntries: [{ encounterKey: encounter.key, entryId: 'missing', reason: 'capacity' }] }; } },
  { id: 'derived-statistics', make: p => ({ ...p, statistics: { ...p.statistics, totalQuantity: p.statistics.totalQuantity + 1 } }) },
  { id: 'malformed-null', make: () => null },
  { id: 'malformed-object', make: () => ({}) },
  { id: 'malformed-array', make: p => ({ ...p, entities: null }) },
  { id: 'budget-zero', make: p => p, budget: 0 },
  { id: 'budget-mid-validation', make: p => p, budget: 20 },
  { id: 'cancelled', make: p => p, cancelled: true },
  { id: 'oversize-input', make: p => ({ ...p, padding: 'x'.repeat(12 * 1024 * 1024) }) },
  { id: 'oversize-generated', make: p => ({ ...p, padding: 'x'.repeat(12 * 1024 * 1024) }), generated: true },
];

export async function characterizeEncounterValidation() {
  const fixture = await encounterLineFixture(3, input => {
    for (const theme of input.roomThemes) theme.requiredContents = [{ id: 'required', contentId: 'content-object', expectedKind: 'object', quantity: 2, customName: 'required', publicDescription: '', gmNotes: '', visibility: 'gm-only' }];
    const [encounter] = input.encounters;
    assert.ok(encounter);
    encounter.entries.push(generationEntry('extra', 'event', false));
    input.profileSnapshot.contents.generateOptionalContents = true;
    for (const kind of CONTENT_KINDS) Object.assign(input.profileSnapshot.contents.optionalContentsByKind[kind], { enabled: true, chancePerRoom: 1, groupsPerSelectedRoom: { min: 1, max: 1 }, quantityPerGroup: { min: 1, max: 1 } });
  }, 'domain-refactor-characterization');
  const result = await generateEncountersAndEntities(fixture.context, fixture.composition, fixture.graph, fixture.placement, fixture.corridors, fixture.factions);
  if (result.status !== 'success') assert.fail('Characterization setup must succeed: ' + JSON.stringify(result));
  const plan = result.plan;
  assert.deepEqual([...new Set(plan.entities.map(e => e.origin.kind))].sort(), ['encounter-entry', 'optional-generated', 'room-theme-required']);
  const model = await prepareEncounterModel(fixture.context, fixture.composition, fixture.graph, fixture.placement, fixture.corridors, fixture.factions, new EncounterRun(fixture.context));
  return validationCases.map(sample => {
    const input = sample.make(structuredClone(plan)), before = hash(input);
    const run = new EncounterRun(fixture.context, {
      ...(sample.budget !== undefined ? { budget: createGenerationWorkBudget(sample.budget) } : {}),
      ...(sample.cancelled ? { signal: AbortSignal.abort() } : {}),
    });
    const ticks: number[] = [], tick = run.tick;
    run.tick = (units = 1) => { ticks.push(units); tick(units); };
    run.random = () => { throw Error('Independent validator must not request randomness'); };
    let outcome;
    try { outcome = { kind: 'returned', issue: validateEncounterEntitiesUsingModel(model, input, run, sample.generated) ?? null }; }
    catch (error) {
      if (!(error instanceof EncounterStop)) throw error;
      outcome = { kind: 'thrown', status: error.status, issue: error.issue };
    }
    assert.equal(hash(input), before, sample.id + ': input mutation');
    assert.equal(run.metrics.randomWords, 0, sample.id);
    return { id: sample.id, inputHash: before, outcome, ticks, metrics: run.metrics };
  });
}
