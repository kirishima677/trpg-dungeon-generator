import type {
  EffectiveGenerationSettings,
  GenerationProfile,
  IntegerRange,
} from "./profile";
import { normalizeEffectiveSettings, record, settingsOf } from "./profile";
import { themeText } from "../dungeonTheme";
import { normalizeSeed } from "../random";

export interface GenerationOverrides {
  roomCount?: IntegerRange;
  maxMapWidthCells?: number;
  maxMapHeightCells?: number;
  factionEnabled?: boolean;
  encounterEnabled?: boolean;
  optionalContentEnabled?: boolean;
}
export interface GenerationRequest {
  generationProfileId: string;
  dungeonThemeId?: string;
  seed?: string;
  overrides?: GenerationOverrides;
}
const OVERRIDES = [
  "roomCount",
  "maxMapWidthCells",
  "maxMapHeightCells",
  "factionEnabled",
  "encounterEnabled",
  "optionalContentEnabled",
];
export function applyGenerationOverrides(
  profile: EffectiveGenerationSettings,
  value: unknown = {},
): EffectiveGenerationSettings {
  const o = record(value, OVERRIDES),
    s = settingsOf(profile);
  // Explicit whitelist; inactive configuration is retained and structurally validated.
  for (const k of [
    "roomCount",
    "maxMapWidthCells",
    "maxMapHeightCells",
  ] as const)
    if (Object.hasOwn(o, k)) Object.assign(s.scale, { [k]: o[k] });
  if (Object.hasOwn(o, "factionEnabled"))
    Object.assign(s.factions, { enabled: o.factionEnabled });
  if (Object.hasOwn(o, "encounterEnabled"))
    Object.assign(s.encounters, { enabled: o.encounterEnabled });
  if (Object.hasOwn(o, "optionalContentEnabled"))
    Object.assign(s.contents, {
      generateOptionalContents: o.optionalContentEnabled,
    });
  if (Object.values(o).some((v) => v === undefined))
    throw new Error("上書き値が未定義です。");
  return normalizeEffectiveSettings(s);
}
export function normalizeGenerationRequest(value: unknown): GenerationRequest {
  const r = record(value, [
    "generationProfileId",
    "dungeonThemeId",
    "seed",
    "overrides",
  ]);
  if (r.overrides !== undefined) record(r.overrides, OVERRIDES);
  return {
    generationProfileId: themeText(
      r.generationProfileId,
      "生成設定ID",
      128,
      true,
    ),
    ...(r.dungeonThemeId === undefined
      ? {}
      : {
          dungeonThemeId: themeText(
            r.dungeonThemeId,
            "Dungeon Theme ID",
            128,
            true,
          ),
        }),
    ...(r.seed === undefined ? {} : { seed: normalizeSeed(r.seed as string) }),
    ...(r.overrides === undefined
      ? {}
      : { overrides: r.overrides as GenerationOverrides }),
  };
}
export interface GenerationInputReader {
  /** All persisted inputs must be read from one consistent transaction. */
  read(request: GenerationRequest): Promise<{
    profile: GenerationProfile;
    dungeonTheme?: unknown;
    pieces: unknown[];
    contents: unknown[];
    roomThemes: unknown[];
    factions: unknown[];
    encounters: unknown[];
  }>;
}
