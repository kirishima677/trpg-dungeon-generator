import { v4 as uuid } from "uuid";
import { CONTENT_KINDS } from "../content";
import type { ContentKind } from "../content";
import { themeDate, themeText } from "../dungeonTheme";
import type { Rotation } from "../types";
import type { QuantitySpec } from "../quantity";
import { normalizeQuantitySpec } from "../quantity";
import { canonicalSerialize, compareIds, deepFreeze } from "./canonical";

export interface IntegerRange {
  min: number;
  max: number;
}
export interface DefinitionWeight {
  definitionId: string;
  weight: number;
}
export interface RoomThemeRule {
  id: string;
  roomThemeId: string;
  minCount: number;
  maxCount?: number;
  weight: number;
}
export interface AdjacencyRule {
  id: string;
  sourceRoomThemeId: string;
  targetRoomThemeId: string;
  relation: "required" | "forbidden" | "preferred" | "discouraged";
  preferenceWeight?: number;
}
export const SEARCH_LIMITS = {
  maxGenerationAttempts: 100,
  maxCompositionAttempts: 10_000,
  maxGraphAttempts: 10_000,
  maxPlacementAttempts: 1_000_000,
  maxBacktrackSteps: 1_000_000,
  maxRoutingAttempts: 100_000,
  maxFactionAttempts: 100_000,
  maxEncounterAttempts: 100_000,
  maxTotalEntities: 500,
  maxTotalWorkUnits: 10_000_000,
} as const;
export const GENERATION_LIMITS = {
  rooms: 200,
  mapSide: 512,
  mapArea: 262_144,
  weight: 2 ** 32,
  rules: 200,
  weights: 500,
  profileBytes: 512 * 1024,
  importBytes: 10 * 1024 * 1024,
  batch: 500,
  snapshotBytes: 20 * 1024 * 1024,
  recipeBytes: 32 * 1024 * 1024,
  pieces: 1000,
  contents: 2000,
  roomThemes: 500,
  factions: 500,
  encounters: 500,
} as const;
export interface OptionalContentSettings {
  enabled: boolean;
  chancePerRoom: number;
  groupsPerSelectedRoom: IntegerRange;
  quantityPerGroup: QuantitySpec;
  defaultWeight: number;
  allowRepeatedDefinitions: boolean;
}
export interface EffectiveGenerationSettings {
  scale: {
    roomCount: IntegerRange;
    maxMapWidthCells: number;
    maxMapHeightCells: number;
    maxTotalOccupiedRoomCells?: number;
  };
  topology: {
    style: "linear" | "branching" | "loop-rich" | "hub-and-spoke" | "mixed";
    requireConnected: true;
    maxRoomDegree: number;
    additionalConnectionCount: IntegerRange;
    branchingPreference: number;
    deadEndPreference: number;
    connectionTypeWeights: { corridor: number; door: number; secret: number };
  };
  roomComposition: {
    defaultRoomThemeWeight: number;
    roomThemeRules: RoomThemeRule[];
    allowUnthemedRooms: boolean;
    unthemedRoomWeight: number;
    adjacencyRules: AdjacencyRule[];
  };
  placement: {
    defaultPieceWeight: number;
    pieceWeights: DefinitionWeight[];
    allowedRotations: Rotation[];
    roomClearanceCells: number;
    placementPreference: "compact" | "balanced" | "spread-out";
  };
  routing: {
    allowCorridorMerging: boolean;
    maxCorridorLengthCells?: number;
    maxTotalCorridorCells?: number;
    preferShortRoutes: boolean;
  };
  factions: {
    enabled: boolean;
    factionCount: IntegerRange;
    defaultFactionWeight: number;
    factionWeights: DefinitionWeight[];
    allowUnclaimedRooms: boolean;
    allowContestedRooms: boolean;
    territoryPreference: "compact" | "distributed" | "mixed";
  };
  encounters: {
    enabled: boolean;
    roomEncounterChance: number;
    encountersPerSelectedRoom: IntegerRange;
    maxTotalEncounters?: number;
    defaultEncounterWeight: number;
    encounterWeights: DefinitionWeight[];
    allowRepeatedTemplates: boolean;
  };
  contents: {
    placeRequiredRoomContents: true;
    generateOptionalContents: boolean;
    optionalContentsByKind: Record<ContentKind, OptionalContentSettings>;
    contentWeights: DefinitionWeight[];
  };
  limits: Record<keyof typeof SEARCH_LIMITS, number>;
}
export interface GenerationProfileDraft extends EffectiveGenerationSettings {
  id: string;
  name: string;
  summary: string;
  description: string;
  tags: string[];
}
export interface GenerationProfile extends GenerationProfileDraft {
  createdAt: string;
  updatedAt: string;
}

export function record(
  value: unknown,
  keys?: readonly string[],
): Record<string, unknown> {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
    throw new Error("設定はJSONオブジェクトで指定してください。");
  const raw = value as Record<string, unknown>;
  if (
    Object.keys(raw).some(
      (k) =>
        ["__proto__", "constructor", "prototype"].includes(k) ||
        (keys && !keys.includes(k)),
    )
  )
    throw new Error("未知の設定項目が含まれています。");
  return raw;
}
export const integer = (
  v: unknown,
  label: string,
  min: number,
  max: number,
): number => {
  if (!Number.isSafeInteger(v) || (v as number) < min || (v as number) > max)
    throw new Error(`${label}は${min}〜${max}の整数で指定してください。`);
  return v as number;
};
const bool = (v: unknown): boolean => {
  if (typeof v !== "boolean") throw new Error("有効・無効を指定してください。");
  return v;
};
const probability = (v: unknown): number => {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 1)
    throw new Error("確率・傾向は0〜1で指定してください。");
  return v;
};
const weight = (v: unknown) => integer(v, "重み", 0, GENERATION_LIMITS.weight);
const id = (v: unknown) => themeText(v, "ID", 128, true);
function choice<T extends string>(v: unknown, values: readonly T[]): T {
  if (!values.includes(v as T)) throw new Error("設定の選択肢が不正です。");
  return v as T;
}
export function range(v: unknown, min: number, max: number): IntegerRange {
  const r = record(v, ["min", "max"]),
    result = {
      min: integer(r.min, "最小値", min, max),
      max: integer(r.max, "最大値", min, max),
    };
  if (result.min > result.max)
    throw new Error("最小値は最大値以下にしてください。");
  return result;
}
function list<T>(
  v: unknown,
  max: number,
  normalize: (v: unknown) => T,
  key: (v: T) => string,
): T[] {
  if (!Array.isArray(v) || v.length > max)
    throw new Error(`規則・重みは${max}件までです。`);
  const values = v.map(normalize),
    ids = values.map(key);
  if (new Set(ids).size !== ids.length)
    throw new Error("規則・参照IDが重複しています。");
  return values.sort((a, b) => compareIds(key(a), key(b)));
}
function weights(v: unknown): DefinitionWeight[] {
  return list(
    v,
    GENERATION_LIMITS.weights,
    (v) => {
      const r = record(v, ["definitionId", "weight"]);
      return { definitionId: id(r.definitionId), weight: weight(r.weight) };
    },
    (v) => v.definitionId,
  );
}
const SETTINGS_KEYS = [
  "scale",
  "topology",
  "roomComposition",
  "placement",
  "routing",
  "factions",
  "encounters",
  "contents",
  "limits",
] as const;
export function normalizeEffectiveSettings(
  value: unknown,
): EffectiveGenerationSettings {
  const raw = record(value, SETTINGS_KEYS);
  const s = record(raw.scale, [
    "roomCount",
    "maxMapWidthCells",
    "maxMapHeightCells",
    "maxTotalOccupiedRoomCells",
  ]);
  const scale = {
    roomCount: range(s.roomCount, 1, 200),
    maxMapWidthCells: integer(s.maxMapWidthCells, "マップ幅", 1, 512),
    maxMapHeightCells: integer(s.maxMapHeightCells, "マップ高さ", 1, 512),
    ...(s.maxTotalOccupiedRoomCells === undefined
      ? {}
      : {
          maxTotalOccupiedRoomCells: integer(
            s.maxTotalOccupiedRoomCells,
            "部屋の床セル上限",
            1,
            262144,
          ),
        }),
  };
  const t = record(raw.topology, [
    "style",
    "requireConnected",
    "maxRoomDegree",
    "additionalConnectionCount",
    "branchingPreference",
    "deadEndPreference",
    "connectionTypeWeights",
  ]);
  if (t.requireConnected !== true)
    throw new Error("通常接続による連結性は必須です。");
  const tw = record(t.connectionTypeWeights, ["corridor", "door", "secret"]);
  const topology: EffectiveGenerationSettings["topology"] = {
    style: choice(t.style, [
      "linear",
      "branching",
      "loop-rich",
      "hub-and-spoke",
      "mixed",
    ]),
    requireConnected: true,
    maxRoomDegree: integer(t.maxRoomDegree, "最大接続次数", 1, 199),
    additionalConnectionCount: range(t.additionalConnectionCount, 0, 19701),
    branchingPreference: probability(t.branchingPreference),
    deadEndPreference: probability(t.deadEndPreference),
    connectionTypeWeights: {
      corridor: weight(tw.corridor),
      door: weight(tw.door),
      secret: weight(tw.secret),
    },
  };
  const c = record(raw.roomComposition, [
    "defaultRoomThemeWeight",
    "roomThemeRules",
    "allowUnthemedRooms",
    "unthemedRoomWeight",
    "adjacencyRules",
  ]);
  const roomThemeRules = list(
    c.roomThemeRules,
    200,
    (v) => {
      const r = record(v, [
          "id",
          "roomThemeId",
          "minCount",
          "maxCount",
          "weight",
        ]),
        minCount = integer(r.minCount, "必須部屋数", 0, 200),
        maxCount =
          r.maxCount === undefined
            ? undefined
            : integer(r.maxCount, "最大出現数", 0, 200);
      if (maxCount !== undefined && minCount > maxCount)
        throw new Error("必須部屋数は最大出現数以下にしてください。");
      return {
        id: id(r.id),
        roomThemeId: id(r.roomThemeId),
        minCount,
        ...(maxCount === undefined ? {} : { maxCount }),
        weight: weight(r.weight),
      };
    },
    (v) => v.id,
  );
  if (
    new Set(roomThemeRules.map((r) => r.roomThemeId)).size !==
    roomThemeRules.length
  )
    throw new Error("Room Theme規則が重複しています。");
  const adjacencyRules = list(
    c.adjacencyRules,
    200,
    (v) => {
      const r = record(v, [
        "id",
        "sourceRoomThemeId",
        "targetRoomThemeId",
        "relation",
        "preferenceWeight",
      ]);
      return {
        id: id(r.id),
        sourceRoomThemeId: id(r.sourceRoomThemeId),
        targetRoomThemeId: id(r.targetRoomThemeId),
        relation: choice(r.relation, [
          "required",
          "forbidden",
          "preferred",
          "discouraged",
        ]),
        ...(r.preferenceWeight === undefined
          ? {}
          : { preferenceWeight: weight(r.preferenceWeight) }),
      };
    },
    (v) => v.id,
  );
  if (
    new Set(
      adjacencyRules.map((r) =>
        JSON.stringify([
          r.relation,
          r.relation === "forbidden"
            ? [r.sourceRoomThemeId, r.targetRoomThemeId].sort(compareIds)
            : [r.sourceRoomThemeId, r.targetRoomThemeId],
        ]),
      ),
    ).size !== adjacencyRules.length
  )
    throw new Error("同じ隣接規則が重複しています。");
  const roomComposition = {
    defaultRoomThemeWeight: weight(c.defaultRoomThemeWeight),
    roomThemeRules,
    allowUnthemedRooms: bool(c.allowUnthemedRooms),
    unthemedRoomWeight: weight(c.unthemedRoomWeight),
    adjacencyRules,
  };
  const p = record(raw.placement, [
    "defaultPieceWeight",
    "pieceWeights",
    "allowedRotations",
    "roomClearanceCells",
    "placementPreference",
  ]);
  if (
    !Array.isArray(p.allowedRotations) ||
    !p.allowedRotations.length ||
    p.allowedRotations.length > 4 ||
    p.allowedRotations.some((r) => ![0, 90, 180, 270].includes(r)) ||
    new Set(p.allowedRotations).size !== p.allowedRotations.length
  )
    throw new Error(
      "許可する回転は0・90・180・270度から重複せず選択してください。",
    );
  const placement: EffectiveGenerationSettings["placement"] = {
    defaultPieceWeight: weight(p.defaultPieceWeight),
    pieceWeights: weights(p.pieceWeights),
    allowedRotations: [...p.allowedRotations].sort((a, b) => a - b),
    roomClearanceCells: integer(p.roomClearanceCells, "部屋の間隔", 0, 512),
    placementPreference: choice(p.placementPreference, [
      "compact",
      "balanced",
      "spread-out",
    ]),
  };
  const r = record(raw.routing, [
    "allowCorridorMerging",
    "maxCorridorLengthCells",
    "maxTotalCorridorCells",
    "preferShortRoutes",
  ]);
  const routing = {
    allowCorridorMerging: bool(r.allowCorridorMerging),
    preferShortRoutes: bool(r.preferShortRoutes),
    ...(r.maxCorridorLengthCells === undefined
      ? {}
      : {
          maxCorridorLengthCells: integer(
            r.maxCorridorLengthCells,
            "接続ごとの通路長",
            1,
            4096,
          ),
        }),
    ...(r.maxTotalCorridorCells === undefined
      ? {}
      : {
          maxTotalCorridorCells: integer(
            r.maxTotalCorridorCells,
            "共有を除く通路セル上限",
            1,
            16384,
          ),
        }),
  };
  const f = record(raw.factions, [
    "enabled",
    "factionCount",
    "defaultFactionWeight",
    "factionWeights",
    "allowUnclaimedRooms",
    "allowContestedRooms",
    "territoryPreference",
  ]);
  const factions: EffectiveGenerationSettings["factions"] = {
    enabled: bool(f.enabled),
    factionCount: range(f.factionCount, 0, 50),
    defaultFactionWeight: weight(f.defaultFactionWeight),
    factionWeights: weights(f.factionWeights),
    allowUnclaimedRooms: bool(f.allowUnclaimedRooms),
    allowContestedRooms: bool(f.allowContestedRooms),
    territoryPreference: choice(f.territoryPreference, [
      "compact",
      "distributed",
      "mixed",
    ]),
  };
  const e = record(raw.encounters, [
    "enabled",
    "roomEncounterChance",
    "encountersPerSelectedRoom",
    "maxTotalEncounters",
    "defaultEncounterWeight",
    "encounterWeights",
    "allowRepeatedTemplates",
  ]);
  const encounters = {
    enabled: bool(e.enabled),
    roomEncounterChance: probability(e.roomEncounterChance),
    encountersPerSelectedRoom: range(e.encountersPerSelectedRoom, 1, 20),
    defaultEncounterWeight: weight(e.defaultEncounterWeight),
    encounterWeights: weights(e.encounterWeights),
    allowRepeatedTemplates: bool(e.allowRepeatedTemplates),
    ...(e.maxTotalEncounters === undefined
      ? {}
      : {
          maxTotalEncounters: integer(
            e.maxTotalEncounters,
            "Encounter総数上限",
            1,
            200,
          ),
        }),
  };
  const n = record(raw.contents, [
    "placeRequiredRoomContents",
    "generateOptionalContents",
    "optionalContentsByKind",
    "contentWeights",
  ]);
  if (n.placeRequiredRoomContents !== true)
    throw new Error("Room Themeの必須素材は配置対象にする必要があります。");
  const byKind = record(n.optionalContentsByKind, CONTENT_KINDS);
  const optionalContentsByKind = Object.fromEntries(
    CONTENT_KINDS.map((kind) => {
      const v = record(byKind[kind], [
        "enabled",
        "chancePerRoom",
        "groupsPerSelectedRoom",
        "quantityPerGroup",
        "defaultWeight",
        "allowRepeatedDefinitions",
      ]);
      return [
        kind,
        {
          enabled: bool(v.enabled),
          chancePerRoom: probability(v.chancePerRoom),
          groupsPerSelectedRoom: range(v.groupsPerSelectedRoom, 1, 50),
          quantityPerGroup: normalizeQuantitySpec(
            record(v.quantityPerGroup, ["min", "max"]),
          ),
          defaultWeight: weight(v.defaultWeight),
          allowRepeatedDefinitions: bool(v.allowRepeatedDefinitions),
        },
      ];
    }),
  ) as Record<ContentKind, OptionalContentSettings>;
  const contents = {
    placeRequiredRoomContents: true as const,
    generateOptionalContents: bool(n.generateOptionalContents),
    optionalContentsByKind,
    contentWeights: weights(n.contentWeights),
  };
  const l = record(raw.limits, Object.keys(SEARCH_LIMITS)),
    limits = Object.fromEntries(
      Object.entries(SEARCH_LIMITS).map(([k, max]) => [
        k,
        integer(l[k], k, 1, max),
      ]),
    ) as EffectiveGenerationSettings["limits"];
  return {
    scale,
    topology,
    roomComposition,
    placement,
    routing,
    factions,
    encounters,
    contents,
    limits,
  };
}
export function settingsOf(
  value: EffectiveGenerationSettings,
): EffectiveGenerationSettings {
  return normalizeEffectiveSettings(
    Object.fromEntries(SETTINGS_KEYS.map((k) => [k, value[k]])),
  );
}
export function normalizeProfileDraft(value: unknown): GenerationProfileDraft {
  const r = record(value, [
    ...SETTINGS_KEYS,
    "id",
    "name",
    "summary",
    "description",
    "tags",
    "createdAt",
    "updatedAt",
  ]);
  if (
    !Array.isArray(r.tags) ||
    r.tags.length > 50 ||
    r.tags.some((t) => typeof t !== "string" || t.length > 64)
  )
    throw new Error("タグは各64文字・50件までです。");
  const result = {
    id: id(r.id),
    name: themeText(r.name, "設定名", 200, true).trim(),
    summary: themeText(r.summary, "概要", 1000),
    description: themeText(r.description, "説明", 100000),
    tags: [
      ...new Set(r.tags.map((t: string) => t.trim()).filter(Boolean)),
    ].sort(compareIds),
    ...normalizeEffectiveSettings(
      Object.fromEntries(SETTINGS_KEYS.map((k) => [k, r[k]])),
    ),
  };
  if (
    new TextEncoder().encode(canonicalSerialize(result)).length >
    GENERATION_LIMITS.profileBytes
  )
    throw new Error("生成設定は512 KiBまでです。");
  return result;
}
export function normalizeProfile(value: unknown): GenerationProfile {
  const d = normalizeProfileDraft(value),
    r = record(value),
    createdAt = themeDate(r.createdAt),
    updatedAt = themeDate(r.updatedAt);
  if (createdAt > updatedAt)
    throw new Error("更新日時は作成日時以降にしてください。");
  const result = { ...d, createdAt, updatedAt };
  if (
    new TextEncoder().encode(canonicalSerialize(result)).length >
    GENERATION_LIMITS.profileBytes
  )
    throw new Error("生成設定は512 KiBまでです。");
  return result;
}
export function newGenerationProfile(): GenerationProfileDraft {
  return {
    id: uuid(),
    name: "新しい生成設定",
    summary: "",
    description: "",
    tags: [],
    scale: {
      roomCount: { min: 5, max: 8 },
      maxMapWidthCells: 128,
      maxMapHeightCells: 128,
    },
    topology: {
      style: "linear",
      requireConnected: true,
      maxRoomDegree: 3,
      additionalConnectionCount: { min: 0, max: 0 },
      branchingPreference: 0.5,
      deadEndPreference: 0.5,
      connectionTypeWeights: { corridor: 1, door: 1, secret: 0 },
    },
    roomComposition: {
      defaultRoomThemeWeight: 1,
      roomThemeRules: [],
      allowUnthemedRooms: true,
      unthemedRoomWeight: 1,
      adjacencyRules: [],
    },
    placement: {
      defaultPieceWeight: 1,
      pieceWeights: [],
      allowedRotations: [0, 90, 180, 270],
      roomClearanceCells: 1,
      placementPreference: "balanced",
    },
    routing: { allowCorridorMerging: true, preferShortRoutes: true },
    factions: {
      enabled: false,
      factionCount: { min: 1, max: 2 },
      defaultFactionWeight: 1,
      factionWeights: [],
      allowUnclaimedRooms: true,
      allowContestedRooms: false,
      territoryPreference: "compact",
    },
    encounters: {
      enabled: false,
      roomEncounterChance: 0.5,
      encountersPerSelectedRoom: { min: 1, max: 1 },
      defaultEncounterWeight: 1,
      encounterWeights: [],
      allowRepeatedTemplates: false,
    },
    contents: {
      placeRequiredRoomContents: true,
      generateOptionalContents: false,
      contentWeights: [],
      optionalContentsByKind: Object.fromEntries(
        CONTENT_KINDS.map((k) => [
          k,
          {
            enabled: true,
            chancePerRoom: 0.25,
            groupsPerSelectedRoom: { min: 1, max: 1 },
            quantityPerGroup: { min: 1, max: 1 },
            defaultWeight: 1,
            allowRepeatedDefinitions: false,
          },
        ]),
      ) as Record<ContentKind, OptionalContentSettings>,
    },
    limits: {
      maxGenerationAttempts: 10,
      maxCompositionAttempts: 100,
      maxGraphAttempts: 200,
      maxPlacementAttempts: 10000,
      maxBacktrackSteps: 5000,
      maxRoutingAttempts: 5000,
      maxFactionAttempts: 500,
      maxEncounterAttempts: 1000,
      maxTotalEntities: 500,
      maxTotalWorkUnits: 100000,
    },
  };
}
export function duplicateGenerationProfile(
  value: GenerationProfileDraft,
): GenerationProfileDraft {
  const d = normalizeProfileDraft(value);
  return {
    ...d,
    id: uuid(),
    name: d.name.length > 196 ? d.name : `${d.name}（複製）`,
    roomComposition: {
      ...d.roomComposition,
      roomThemeRules: d.roomComposition.roomThemeRules.map((r) => ({
        ...r,
        id: uuid(),
      })),
      adjacencyRules: d.roomComposition.adjacencyRules.map((r) => ({
        ...r,
        id: uuid(),
      })),
    },
  };
}
export const sameProfile = (a: GenerationProfile, b: GenerationProfile) =>
  canonicalSerialize(normalizeProfileDraft(a)) ===
  canonicalSerialize(normalizeProfileDraft(b));
const presetDate = "2026-11-28T00:00:00.000Z";
export const GENERATION_PRESETS: readonly GenerationProfile[] = deepFreeze(
  [
    ["small-linear", "Small Linear Dungeon", 5, 8, "linear", 3, 0, 0, 0, 0],
    [
      "standard-branching",
      "Standard Branching Dungeon",
      10,
      20,
      "branching",
      4,
      0,
      2,
      1,
      2,
    ],
    ["complex", "Complex Dungeon", 20, 40, "mixed", 4, 2, 5, 2, 4],
    ["large-faction", "Large Faction Dungeon", 40, 80, "mixed", 5, 3, 8, 3, 5],
  ].map(
    ([
      key,
      name,
      min,
      max,
      style,
      degree,
      extraMin,
      extraMax,
      factionMin,
      factionMax,
    ]) => {
      const d = newGenerationProfile();
      return normalizeProfile({
        ...d,
        id: `builtin-generation-${key}`,
        name,
        scale: { ...d.scale, roomCount: { min, max } },
        topology: {
          ...d.topology,
          style,
          maxRoomDegree: degree,
          additionalConnectionCount: { min: extraMin, max: extraMax },
        },
        factions: {
          ...d.factions,
          enabled: factionMax !== 0,
          factionCount: { min: factionMin, max: factionMax },
        },
        createdAt: presetDate,
        updatedAt: presetDate,
      });
    },
  ),
);
export const isBuiltinProfile = (id: string) =>
  GENERATION_PRESETS.some((p) => p.id === id);
