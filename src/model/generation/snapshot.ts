import type { Piece } from "../types";
import type { ContentDefinition } from "../content";
import type { DungeonTheme } from "../dungeonTheme";
import type { RoomTheme } from "../roomTheme";
import type { FactionDefinition } from "../faction";
import type { EncounterTemplate } from "../encounter/template";
import { normalizePiece } from "../../editor/pieces/pieceDefinition";
import { normalizeContent } from "../content";
import { normalizeTheme } from "../dungeonTheme";
import { normalizeRoomTheme } from "../roomTheme";
import { normalizeFaction } from "../faction";
import { normalizeEncounterTemplate } from "../encounter/template";
import {
  GENERATION_LIMITS,
  normalizeProfile,
  normalizeEffectiveSettings,
  record,
} from "./profile";
import type { GenerationProfile, EffectiveGenerationSettings } from "./profile";
import { canonicalSerialize, compareIds, deepFreeze } from "./canonical";
import { applyGenerationOverrides } from "./request";
import { GenerationInputError } from "./errors";

export const SNAPSHOT_VERSION = "1.0.0";
export interface GenerationInputSnapshot {
  schemaVersion: typeof SNAPSHOT_VERSION;
  profileSnapshot: GenerationProfile;
  effectiveSettings: EffectiveGenerationSettings;
  dungeonThemeSnapshot?: DungeonTheme;
  pieces: Piece[];
  contents: ContentDefinition[];
  roomThemes: RoomTheme[];
  factions: FactionDefinition[];
  encounters: EncounterTemplate[];
}
export const snapshotByteSize = (value: unknown) =>
  new TextEncoder().encode(canonicalSerialize(value)).length;
/** Only string arrays are sets in existing definitions; object arrays retain evaluation order.
 * In particular Encounter entries, roles and relations are never sorted here. */
function sortSets<T>(value: T): T {
  if (Array.isArray(value))
    return (
      value.every((v) => typeof v === "string")
        ? [...value].sort(compareIds)
        : value.map(sortSets)
    ) as T;
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, sortSets(v)]),
    ) as T;
  return value;
}
function library<T extends { id: string }>(
  value: unknown,
  max: number,
  normalize: (v: unknown) => T,
): T[] {
  if (!Array.isArray(value) || value.length > max)
    throw new Error(`ライブラリの件数上限（${max}件）を超えています。`);
  const values = value.map((v) => sortSets(normalize(v)));
  if (new Set(values.map((v) => v.id)).size !== values.length)
    throw new Error("Snapshot内でDefinition IDが重複しています。");
  return values.sort((a, b) => compareIds(a.id, b.id));
}
export function normalizeInputSnapshot(
  value: unknown,
): GenerationInputSnapshot {
  // Inspect raw input before normalizers strip fields. Never silently truncate oversize input.
  if (snapshotByteSize(value) > GENERATION_LIMITS.snapshotBytes)
    throw new GenerationInputError(
      "SNAPSHOT_SIZE_LIMIT_EXCEEDED",
      "Snapshotは20 MiBまでです。",
    );
  const r = record(value, [
    "schemaVersion",
    "profileSnapshot",
    "effectiveSettings",
    "dungeonThemeSnapshot",
    "pieces",
    "contents",
    "roomThemes",
    "factions",
    "encounters",
  ]);
  if (r.schemaVersion !== SNAPSHOT_VERSION)
    throw new GenerationInputError(
      "UNSUPPORTED_SNAPSHOT_VERSION",
      "未対応のSnapshotバージョンです。",
    );
  const result: GenerationInputSnapshot = {
    schemaVersion: SNAPSHOT_VERSION,
    profileSnapshot: normalizeProfile(r.profileSnapshot),
    effectiveSettings: normalizeEffectiveSettings(r.effectiveSettings),
    ...(r.dungeonThemeSnapshot === undefined
      ? {}
      : {
          dungeonThemeSnapshot: sortSets(
            normalizeTheme(r.dungeonThemeSnapshot),
          ),
        }),
    pieces: library(r.pieces, GENERATION_LIMITS.pieces, normalizePiece),
    contents: library(r.contents, GENERATION_LIMITS.contents, normalizeContent),
    roomThemes: library(
      r.roomThemes,
      GENERATION_LIMITS.roomThemes,
      normalizeRoomTheme,
    ),
    factions: library(r.factions, GENERATION_LIMITS.factions, normalizeFaction),
    encounters: library(
      r.encounters,
      GENERATION_LIMITS.encounters,
      normalizeEncounterTemplate,
    ),
  };
  const e = result.effectiveSettings;
  const derived = applyGenerationOverrides(result.profileSnapshot, {
    roomCount: e.scale.roomCount,
    maxMapWidthCells: e.scale.maxMapWidthCells,
    maxMapHeightCells: e.scale.maxMapHeightCells,
    factionEnabled: e.factions.enabled,
    encounterEnabled: e.encounters.enabled,
    optionalContentEnabled: e.contents.generateOptionalContents,
  });
  if (canonicalSerialize(derived) !== canonicalSerialize(e))
    throw new Error(
      "Profileと実効設定の差分が、許可された上書き項目を超えています。",
    );
  if (snapshotByteSize(result) > GENERATION_LIMITS.snapshotBytes)
    throw new GenerationInputError(
      "SNAPSHOT_SIZE_LIMIT_EXCEEDED",
      "Snapshotは20 MiBまでです。",
    );
  return deepFreeze(result);
}
