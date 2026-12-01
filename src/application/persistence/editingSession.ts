import { DungeonPersistenceError } from '../../repository/dungeonPersistence';

export type SaveStatus = 'clean' | 'dirty' | 'saving' | 'failed' | 'conflict' | 'deleted';
export interface SavedDraft<T> { draft: T; revision: string }
export interface EditingSnapshot<T> {
  readonly draft: T;
  readonly revision: string | null;
  readonly status: SaveStatus;
  readonly dirty: boolean;
  readonly externalChange: boolean;
  readonly error: Error | null;
  readonly epoch: number;
}

/** Single-flight saves. An edit or a new session can invalidate an async completion. */
export function createEditingSession<T>(
  draft: T,
  revision: string | null,
  persist: (draft: T, revision: string | null) => Promise<SavedDraft<T>>,
) {
  let state: EditingSnapshot<T> = {
    draft, revision, status: revision === null ? 'dirty' : 'clean',
    dirty: revision === null, externalChange: false, error: null, epoch: 0,
  };
  let edits = 0;
  let flight: { epoch: number; promise: Promise<SavedDraft<T>> } | undefined;
  const listeners = new Set<() => void>();
  function update(patch: Partial<EditingSnapshot<T>>) {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  }
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    open(next: T, nextRevision: string | null) {
      edits++;
      update({ draft: next, revision: nextRevision, epoch: state.epoch + 1,
        status: nextRevision === null ? 'dirty' : 'clean', dirty: nextRevision === null,
        externalChange: false, error: null });
    },
    edit(next: T) {
      if (Object.is(next, state.draft)) return;
      edits++;
      update({ draft: next, dirty: true,
        status: ['saving', 'conflict', 'deleted', 'failed'].includes(state.status) ? state.status : 'dirty' });
    },
    observeRevision(remote: string | null) {
      if (remote !== state.revision && !state.externalChange) update({ externalChange: true });
    },
    save(): Promise<SavedDraft<T>> {
      if (flight?.epoch === state.epoch) return flight.promise;
      if (state.status === 'conflict' || state.status === 'deleted') {
        return Promise.reject(state.error ?? new Error('最新の保存内容を確認してください。'));
      }
      const started = state, startedEdits = edits;
      update({ status: 'saving', error: null });
      const promise = Promise.resolve().then(async () => {
        try {
          const saved = await persist(started.draft, started.revision);
          if (state.epoch === started.epoch) {
            const dirty = edits !== startedEdits;
            update({ revision: saved.revision, dirty, status: dirty ? 'dirty' : 'clean',
              externalChange: false, error: null });
          }
          return saved;
        } catch (caught) {
          const error = caught instanceof Error ? caught : new Error('保存に失敗しました。編集内容は保持されています。');
          if (state.epoch === started.epoch) update({ error,
            status: error instanceof DungeonPersistenceError
              ? error.kind === 'conflict' ? 'conflict' : 'deleted' : 'failed' });
          throw error;
        } finally {
          if (flight?.epoch === started.epoch) flight = undefined;
        }
      });
      flight = { epoch: started.epoch, promise };
      return promise;
    },
  };
}
