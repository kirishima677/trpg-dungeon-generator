import Dexie from 'dexie';
import { v4 as uuid } from 'uuid';
import { db, type DungeonDB } from '../db';
import { assertDungeonDocument } from '../model/dungeonValidation';
import type { DungeonDocument } from '../model/types';
import type { DungeonDocumentInput } from '../model/normalizeDungeon';
import { SCHEMA_VERSION } from '../model/dungeonSchema';
import { canonicalSerialize } from '../model/generation/canonical';
import { DungeonPersistenceError } from './dungeonPersistence';
import type { DungeonRepository, DungeonRevision, VersionedDungeon } from './dungeonPersistence';
import { notifyDungeonChanged, type DungeonChangedEvent } from './dungeonEvents';

function normalizeStructure(dungeon: DungeonDocumentInput, existing: DungeonDocument | undefined): DungeonDocument {
      // Older partial editor saves did not carry entities. Preserve the stored array and validate room references.
      const theme = Object.hasOwn(dungeon, 'theme') || dungeon.version === SCHEMA_VERSION ? dungeon.theme : existing?.theme;
      const rooms = dungeon.version === SCHEMA_VERSION ? dungeon.rooms : dungeon.rooms.map(room => Object.hasOwn(room, 'roomTheme') ? room : {
        ...room, roomTheme: existing?.rooms.find(r => r.id === room.id)?.roomTheme,
      });
      const legacy=dungeon.version!==SCHEMA_VERSION;
      const previousEntities=new Map(existing?.entities.map(e=>[e.id,e]));
      const entities=(dungeon.entities??existing?.entities??[]).map(e=>{
        const previous=previousEntities.get(e.id);
        const entity=legacy&&!Object.hasOwn(e,'factionId')&&previous?.factionId?{...e,factionId:previous.factionId}:e;
        return legacy&&!Object.hasOwn(e,'origin')&&previous?.origin?.type==='encounter'?{...entity,origin:previous.origin}:entity;
      });
      return assertDungeonDocument({ ...dungeon, rooms, entities, theme,encounters:dungeon.encounters===undefined&&legacy?existing?.encounters.filter(e=>rooms.some(r=>r.id===e.roomId)):dungeon.encounters,
        factions:dungeon.factions===undefined&&legacy?existing?.factions:dungeon.factions,factionRelations:dungeon.factionRelations===undefined&&legacy?existing?.factionRelations:dungeon.factionRelations,
        roomFactionAssignments:dungeon.roomFactionAssignments===undefined&&legacy?existing?.roomFactionAssignments.filter(a=>rooms.some(r=>r.id===a.roomId)):dungeon.roomFactionAssignments });
}


export function createDungeonRepository(
  database: DungeonDB,
  notify: (event: DungeonChangedEvent) => void = notifyDungeonChanged,
): DungeonRepository {
  const { dungeons, dungeonRevisions } = database;
  const transaction = <T>(work: () => Promise<T>) => database.transaction('rw', dungeons, dungeonRevisions, work);

  function changed(id: string, revision: DungeonRevision | null): void {
    const emit = () => {
      try { notify({ type: 'DUNGEON_CHANGED', dungeonId: id, revision }); }
      catch { /* Notifications never change the result of a committed save. */ }
    };
    let current = Dexie.currentTransaction;
    while (current.parent) current = current.parent;
    current.on('complete', emit);
  }

  async function revisionFor(id: string): Promise<DungeonRevision> {
    const existing = await dungeonRevisions.get(id);
    if (existing) return existing.revision;
    const revision = uuid();
    await dungeonRevisions.add({ id, revision });
    return revision;
  }

  async function expected(id: string, revision: DungeonRevision | null): Promise<DungeonDocument | undefined> {
    const existing = await dungeons.get(id);
    if (revision === null) {
      if (existing) throw new DungeonPersistenceError('conflict');
    } else {
      if (!existing) throw new DungeonPersistenceError('not-found');
      if (await revisionFor(id) !== revision) throw new DungeonPersistenceError('conflict');
    }
    return existing ? assertDungeonDocument(existing) : undefined;
  }

  async function write(document: DungeonDocument): Promise<VersionedDungeon> {
    const revision = uuid();
    await dungeons.put(document);
    await dungeonRevisions.put({ id: document.id, revision });
    changed(document.id, revision);
    return { document, revision };
  }

  return {
    async load(id) {
      const document = await dungeons.get(id);
      return document ? assertDungeonDocument(document) : undefined;
    },
    async loadVersioned(id) {
      return transaction(async () => {
        const document = await dungeons.get(id);
        if (!document) return undefined;
        return { document: assertDungeonDocument(document), revision: await revisionFor(id) };
      });
    },
    async list() {
      return (await dungeons.orderBy('updatedAt').reverse().toArray()).map(d => assertDungeonDocument(d));
    },
    async save(value, expectedRevision = null) {
      const document = assertDungeonDocument(value);
      return transaction(async () => {
        await expected(document.id, expectedRevision);
        return write(document);
      });
    },
    async saveMainEditorSnapshot(value, expectedRevision = null) {
      return transaction(async () => {
        const existing = await expected(value.id, expectedRevision);
        const normalized = normalizeStructure(value, existing);
        return write(assertDungeonDocument({ ...normalized, markdown: existing?.markdown ?? normalized.markdown }));
      });
    },
    async saveMarkdown(id, markdown, updatedAt, expectedRevision) {
      if (typeof expectedRevision !== 'string' || !expectedRevision) throw new DungeonPersistenceError('conflict');
      return transaction(async () => {
        const existing = await expected(id, expectedRevision);
        if (!existing) throw new DungeonPersistenceError('not-found');
        return write(assertDungeonDocument({ ...existing, markdown, updatedAt }));
      });
    },
    async delete(id, expectedRevision) {
      if (typeof expectedRevision !== 'string' || !expectedRevision) throw new DungeonPersistenceError('conflict');
      await transaction(async () => {
        await expected(id, expectedRevision);
        await dungeons.delete(id);
        await dungeonRevisions.delete(id);
        changed(id, null);
      });
    },
    async saveAll(values) {
      const documents = values.map(d => assertDungeonDocument(d));
      await transaction(async () => {
        for (const document of documents) {
          await expected(document.id, null);
          await write(document);
        }
      });
    },
    async createGenerated(value) {
      const document = assertDungeonDocument(value);
      return transaction(async () => {
        const existing = await dungeons.get(document.id);
        if (existing) return canonicalSerialize(assertDungeonDocument(existing)) === canonicalSerialize(document) ? 'already-applied' : 'conflict';
        await write(document);
        return 'created';
      });
    },
  };
}

export const dungeonRepository = createDungeonRepository(db);

export const settingsRepository = {
  async get<T>(key: string): Promise<T | undefined> {
    const row = await db.settings.get(key);
    return row?.value as T | undefined;
  },

  async set(key: string, value: unknown): Promise<void> {
    await db.settings.put({ key, value });
  },
};
