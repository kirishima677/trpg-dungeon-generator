import {
  newGenerationProfile,
  normalizeProfile,
  settingsOf,
} from "../../src/model/generation/profile";
import type { GenerationProfile } from "../../src/model/generation/profile";
import type { GenerationInputSnapshot } from "../../src/model/generation/snapshot";
import {
  normalizeInputSnapshot,
  SNAPSHOT_VERSION,
} from "../../src/model/generation/snapshot";
import { CONTENT_KINDS } from "../../src/model/content";
import { DEFAULT_PIECES } from "../../src/model/pieceLibrary";
import { contentFixture, entityTimestamp } from "./entityFixture";
import { roomThemeFixture } from "./roomThemeFixture";
import { factionFixture } from "./factionFixture";
import { encounterTemplateFixture } from "./encounterFixture";
export function generationProfileFixture(): GenerationProfile {
  return normalizeProfile({
    ...newGenerationProfile(),
    id: "profile-fixture",
    name: "生成設定の検証",
    createdAt: entityTimestamp,
    updatedAt: entityTimestamp,
  });
}
export function generationSnapshotFixture(
  profile = generationProfileFixture(),
): GenerationInputSnapshot {
  return normalizeInputSnapshot({
    schemaVersion: SNAPSHOT_VERSION,
    profileSnapshot: profile,
    effectiveSettings: settingsOf(profile),
    pieces: DEFAULT_PIECES,
    contents: CONTENT_KINDS.map((k) => contentFixture(k)),
    roomThemes: [roomThemeFixture()],
    factions: [factionFixture()],
    encounters: [encounterTemplateFixture()],
  });
}
