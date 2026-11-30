export const DUNGEON_CHANNEL_NAME = 'trpg-dungeon-generator-persistence-v1';
export interface DungeonChangedEvent {
  type: 'DUNGEON_CHANGED';
  dungeonId: string;
  revision: string | null;
}
export function isDungeonChangedEvent(value: unknown): value is DungeonChangedEvent {
  return typeof value === 'object' && value !== null
    && 'type' in value && value.type === 'DUNGEON_CHANGED'
    && 'dungeonId' in value && typeof value.dungeonId === 'string'
    && 'revision' in value && (value.revision === null || typeof value.revision === 'string');
}
/** Optional hint only. Missing/late notifications cannot bypass repository CAS. */
export function notifyDungeonChanged(event: DungeonChangedEvent): void {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
  try {
    const channel = new BroadcastChannel(DUNGEON_CHANNEL_NAME);
    channel.postMessage(event);
    channel.close();
  } catch {
    // A committed save remains successful when optional notification is unavailable.
  }
}
