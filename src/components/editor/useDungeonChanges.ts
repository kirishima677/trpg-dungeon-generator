import { useEffect } from 'react';
import { DUNGEON_CHANNEL_NAME, isDungeonChangedEvent } from '../../repository/dungeonEvents';

/** Focus fallback works even when BroadcastChannel is missing. Payload never contains Document content. */
export function useDungeonChanges(id: string | null, inspect: () => Promise<void>): void {
  useEffect(() => {
    const refresh = () => { void inspect().catch(() => { /* Saving still checks the repository atomically. */ }); };
    let channel: BroadcastChannel | null = null;
    try { if (typeof BroadcastChannel !== 'undefined') channel = new BroadcastChannel(DUNGEON_CHANNEL_NAME); }
    catch { /* Some browser contexts expose the API but forbid opening a channel. */ }
    if (channel) channel.onmessage = event => {
      const value: unknown = event.data;
      if (isDungeonChangedEvent(value) && value.dungeonId === id) refresh();
    };
    window.addEventListener('focus', refresh);
    return () => { channel?.close(); window.removeEventListener('focus', refresh); };
  }, [id, inspect]);
}

export function useUnsavedChanges(dirty: boolean): void {
  useEffect(() => {
    if (!dirty) return;
    const preventDiscard = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', preventDiscard);
    return () => window.removeEventListener('beforeunload', preventDiscard);
  }, [dirty]);
}
