import type {EncounterTemplate} from '../model/encounter/template';
import type { FactionDefinition } from '../model/faction';
import Dexie, { type Table } from 'dexie';
import type { DungeonDocument, Piece } from '../model/types';
import type { ContentDefinition } from '../model/content';
import type { DungeonTheme } from '../model/dungeonTheme';
import type { RoomTheme } from '../model/roomTheme';
import type { GenerationProfile } from '../model/generation/profile';
import type { DungeonRevisionRecord } from '../repository/dungeonPersistence';

export interface AppSettings {
  key: string;
  value: unknown;
}

export class DungeonDB extends Dexie {
  dungeons!: Table<DungeonDocument, string>;
  dungeonRevisions!: Table<DungeonRevisionRecord, string>;
  pieceLibrary!: Table<Piece, string>;
  settings!: Table<AppSettings, string>;
  contentDefinitions!: Table<ContentDefinition, string>;
  dungeonThemes!: Table<DungeonTheme, string>;
  encounterTemplates!: Table<EncounterTemplate,string>;
  factionDefinitions!: Table<FactionDefinition,string>;
  roomThemes!: Table<RoomTheme, string>;
  generationProfiles!: Table<GenerationProfile, string>;

  constructor(name = 'TRPGDungeonDB') {
    super(name);
    this.version(1).stores({
      dungeons: 'id, name, updatedAt',
      pieceLibrary: 'id, name, shape',
      settings: 'key',
    });
    this.version(2).stores({ contentDefinitions: 'id, kind, name, updatedAt' });
    this.version(3).stores({ dungeonThemes: 'id, name, genre, category, updatedAt' });
    this.version(4).stores({ roomThemes: 'id, name, genre, category, updatedAt' });
    this.version(5).stores({ factionDefinitions: 'id, name, genre, category, updatedAt' });
    this.version(6).stores({encounterTemplates:'id, name, genre, category, updatedAt'});
    this.version(7).stores({ generationProfiles: 'id, name, updatedAt, *tags' });
    // Retire the old store: old v7 code must not bypass CAS after reopening a newer DB.
    this.version(8).stores({ dungeons: null, dungeonDocuments: 'id, name, updatedAt', dungeonRevisions: 'id' })
      .upgrade(async transaction => {
        const source = transaction.table<DungeonDocument, string>('dungeons');
        const target = transaction.table<DungeonDocument, string>('dungeonDocuments');
        // One row at a time bounds migration memory; all copying/removal is one upgrade transaction.
        let document = await source.orderBy(':id').first();
        while (document) {
          await target.add(document);
          document = await source.where(':id').above(document.id).first();
        }
      });
    // Preserve the logical Repository/Piece-reference API without exposing the retired physical store.
    this.dungeons = this.table<DungeonDocument, string>('dungeonDocuments');
  }
}

export const db = new DungeonDB();
