import type { DungeonDocument } from '../model/types';
import type { DungeonDocumentInput } from '../model/normalizeDungeon';

/** Opaque persistence identity; never a schema version or a generation input. */
export type DungeonRevision = string;
export interface VersionedDungeon {
  document: DungeonDocument;
  revision: DungeonRevision;
}
export interface DungeonRevisionRecord { id: string; revision: DungeonRevision }
export type DungeonPersistenceFailure = 'conflict' | 'not-found';

export class DungeonPersistenceError extends Error {
  readonly kind: DungeonPersistenceFailure;
  constructor(kind: DungeonPersistenceFailure) {
    super(kind === 'conflict'
      ? 'このダンジョンは別の画面で更新されています。現在の編集内容は保持されています。'
      : '保存先のダンジョンは削除されています。現在の編集内容は保持されています。');
    this.name = 'DungeonPersistenceError';
    this.kind = kind;
  }
}

/** All update/delete implementations must compare and write in one atomic transaction. */
export interface DungeonRepository {
  load(id: string): Promise<DungeonDocument | undefined>;
  loadVersioned(id: string): Promise<VersionedDungeon | undefined>;
  list(): Promise<DungeonDocument[]>;
  /** null means create-only. It never permits replacing an existing ID. */
  save(document: DungeonDocument, expectedRevision?: DungeonRevision | null): Promise<VersionedDungeon>;
  saveMainEditorSnapshot(document: DungeonDocumentInput, expectedRevision?: DungeonRevision | null): Promise<VersionedDungeon>;
  saveMarkdown(id: string, markdown: string, updatedAt: string, expectedRevision: DungeonRevision): Promise<VersionedDungeon>;
  delete(id: string, expectedRevision: DungeonRevision): Promise<void>;
  saveAll(documents: DungeonDocument[]): Promise<void>;
  createGenerated(document: DungeonDocument): Promise<'created' | 'already-applied' | 'conflict'>;
}
