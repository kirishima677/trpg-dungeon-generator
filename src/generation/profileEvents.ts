export const PROFILE_CHANNEL = "trpg-dungeon-generator-generation-profiles";
export const GENERATION_PROFILE_LIBRARY_UPDATED =
  "GENERATION_PROFILE_LIBRARY_UPDATED";
export function publishProfileLibraryUpdate() {
  if (typeof BroadcastChannel === "undefined") return;
  try {
    const channel = new BroadcastChannel(PROFILE_CHANNEL);
    try {
      channel.postMessage({ type: GENERATION_PROFILE_LIBRARY_UPDATED });
    } finally {
      channel.close();
    }
  } catch {
    /* Focus refresh recovers a missed notification. */
  }
}
