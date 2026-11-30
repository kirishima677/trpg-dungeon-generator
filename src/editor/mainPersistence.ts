import { createEditingSession } from '../application/persistence/editingSession';
import { dungeonRepository } from '../repository/dungeonRepository';
import { useDungeonStore } from '../store';

const initial = useDungeonStore.getState();
export const mainEditingSession = createEditingSession(initial.dungeon, initial.loadedRevision, async (draft, revision) => {
  const saved = await dungeonRepository.saveMainEditorSnapshot(draft, revision);
  return { draft: saved.document, revision: saved.revision };
});
// Document actions and UI-only actions are distinguished by reference. Provenance changes reset the session.
useDungeonStore.subscribe((state, previous) => {
  if (state.persistenceEpoch !== previous.persistenceEpoch) mainEditingSession.open(state.dungeon, state.loadedRevision);
  else if (state.dungeon !== previous.dungeon) mainEditingSession.edit(state.dungeon);
});
