import {
  newGenerationProfile,
  normalizeProfile,
  settingsOf,
} from "../../src/model/generation/profile";
import type { GenerationProfile } from "../../src/model/generation/profile";
import { newTheme } from "../../src/model/dungeonTheme";
import { newRoomTheme } from "../../src/model/roomTheme";
import { newContent } from "../../src/model/content";
import type { Piece } from "../../src/model/types";
import type { GenerationInputSnapshot } from "../../src/model/generation/snapshot";
import { createGenerationRecipe } from "../../src/model/generation/recipe";
import { buildGenerationContext } from "../../src/model/generation/context";

export const compositionTimestamp = "2026-11-29T00:00:00.000Z";
export function compositionPiece(
  id = "piece-four",
  w = 2,
  h = 2,
  ports = 4,
): Piece {
  const edges = [
    ...Array.from({ length: w }, (_, x) => ({
      direction: "north" as const,
      position: { x, y: 0 },
    })),
    ...Array.from({ length: h }, (_, y) => ({
      direction: "east" as const,
      position: { x: w - 1, y },
    })),
    ...Array.from({ length: w }, (_, x) => ({
      direction: "south" as const,
      position: { x, y: h - 1 },
    })),
    ...Array.from({ length: h }, (_, y) => ({
      direction: "west" as const,
      position: { x: 0, y },
    })),
  ];
  return {
    id,
    name: id,
    shape: "custom",
    cells: Array.from({ length: w * h }, (_, i) => ({
      x: i % w,
      y: Math.floor(i / w),
    })),
    connectors: edges
      .slice(0, ports)
      .map((v, i) => ({ ...v, id: `${id}-port-${i}`, kind: "door", width: 1 })),
    tags: ["composition"],
  };
}
export function compositionFixture(): GenerationInputSnapshot {
  const profile = normalizeProfile({
    ...newGenerationProfile(),
    id: "composition-profile",
    name: "構成検証",
    createdAt: compositionTimestamp,
    updatedAt: compositionTimestamp,
  });
  profile.scale.roomCount = { min: 3, max: 3 };
  profile.roomComposition.allowUnthemedRooms = false;
  profile.roomComposition.defaultRoomThemeWeight = 1;
  profile.topology.maxRoomDegree = 4;
  const themes = ["a", "b", "c"].map((id) => {
    const t = {
      ...newRoomTheme(),
      id,
      name: id,
      createdAt: compositionTimestamp,
      updatedAt: compositionTimestamp,
    };
    t.pieceSelection.mode = "all";
    for (const p of Object.values(t.contentSelection)) p.mode = "all";
    return t;
  });
  const theme = {
    ...newTheme(),
    id: "dungeon-composition",
    name: "構成用Dungeon Theme",
    createdAt: compositionTimestamp,
    updatedAt: compositionTimestamp,
  };
  theme.pieceSelection.mode = "all";
  theme.roomThemeSelection.mode = "all";
  for (const p of Object.values(theme.contentSelection)) p.mode = "all";
  const content = {
    ...newContent("object"),
    id: "content-altar",
    name: "祭壇",
    createdAt: compositionTimestamp,
    updatedAt: compositionTimestamp,
  };
  return {
    schemaVersion: "1.0.0",
    profileSnapshot: profile,
    effectiveSettings: settingsOf(profile),
    dungeonThemeSnapshot: theme,
    pieces: [compositionPiece()],
    contents: [content],
    roomThemes: themes,
    factions: [],
    encounters: [],
  };
}
export type CompositionFixtureChange = (
  profile: GenerationProfile,
  input: GenerationInputSnapshot,
) => void;
export async function prepareCompositionFixture(
  change?: CompositionFixtureChange,
  seed = "composition-test",
) {
  const input = compositionFixture();
  change?.(input.profileSnapshot, input);
  input.effectiveSettings = settingsOf(input.profileSnapshot);
  return buildGenerationContext(await createGenerationRecipe(input, seed));
}
export async function compositionContext(
  change?: CompositionFixtureChange,
  seed = "composition-test",
) {
  const result = await prepareCompositionFixture(change, seed);
  if (result.status !== "ready")
    throw new Error(JSON.stringify(result.diagnostics));
  return result.context;
}
export function sampleCompositionFixture(): GenerationInputSnapshot {
  const input = compositionFixture(),
    p = input.profileSnapshot;
  p.scale.roomCount = { min: 5, max: 10 };
  p.topology.additionalConnectionCount = { min: 0, max: 1 };
  p.topology.style = "branching";
  const rows = [
    ["entrance", "入口", 1, 1, 0],
    ["guard", "見張り部屋", 1, 3, 20],
    ["barracks", "兵舎", 0, 3, 20],
    ["storage", "倉庫", 0, 4, 30],
    ["canteen", "食堂", 0, 2, 15],
    ["prison", "地下牢", 0, 2, 10],
    ["treasury", "宝物庫", 1, 1, 0],
    ["chapel", "礼拝堂", 0, 1, 5],
  ] as const;
  input.roomThemes = rows.map(([id, name]) => ({
    ...structuredClone(input.roomThemes[0]),
    id,
    name,
  }));
  p.roomComposition.roomThemeRules = rows.map(
    ([id, , minCount, maxCount, weight]) => ({
      id: `count-${id}`,
      roomThemeId: id,
      minCount,
      maxCount,
      weight,
    }),
  );
  p.roomComposition.adjacencyRules = [
    {
      id: "treasury-guard",
      sourceRoomThemeId: "treasury",
      targetRoomThemeId: "guard",
      relation: "required",
    },
    {
      id: "prison-guard",
      sourceRoomThemeId: "prison",
      targetRoomThemeId: "guard",
      relation: "required",
    },
    {
      id: "entrance-treasury",
      sourceRoomThemeId: "entrance",
      targetRoomThemeId: "treasury",
      relation: "forbidden",
    },
    {
      id: "canteen-storage",
      sourceRoomThemeId: "canteen",
      targetRoomThemeId: "storage",
      relation: "preferred",
      preferenceWeight: 2,
    },
  ];
  input.roomThemes.find((t) => t.id === "treasury")!.requiredContents = [
    {
      id: "treasure-objects",
      contentId: "content-altar",
      expectedKind: "object",
      quantity: 10,
      customName: "",
      publicDescription: "",
      gmNotes: "",
      visibility: "gm-only",
    },
  ];
  const l = compositionPiece("piece-l", 3, 3, 4);
  l.shape = "l-shape";
  l.cells = l.cells.filter((c) => c.x === 0 || c.y === 0);
  l.connectors = [
    {
      id: "l-north",
      position: { x: 0, y: 0 },
      direction: "north",
      kind: "door",
      width: 1,
    },
    {
      id: "l-west",
      position: { x: 0, y: 0 },
      direction: "west",
      kind: "door",
      width: 1,
    },
    {
      id: "l-east",
      position: { x: 2, y: 0 },
      direction: "east",
      kind: "door",
      width: 1,
    },
    {
      id: "l-south",
      position: { x: 0, y: 2 },
      direction: "south",
      kind: "door",
      width: 1,
    },
  ];
  input.pieces = [
    compositionPiece("piece-one", 2, 2, 1),
    compositionPiece("piece-two", 3, 3, 2),
    compositionPiece("piece-four", 4, 3, 4),
    l,
    compositionPiece("piece-rotated", 2, 5, 4),
  ];
  input.effectiveSettings = settingsOf(p);
  return input;
}
