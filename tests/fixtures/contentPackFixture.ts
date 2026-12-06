import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import type { DungeonDB } from "../../src/db/db";
import { parseContentJson, rejectDuplicateJsonKeys } from "../../src/content/contentJson";
import { parsePieceImport } from "../../src/editor/pieces/pieceJson";
import { parseEncounterJson } from "../../src/encounters/encounterJson";
import { parseFactionJson } from "../../src/factions/factionJson";
import { parseProfileJson } from "../../src/generation/profileJson";
import { parseRoomThemeJson } from "../../src/themes/roomThemeJson";
import { parseThemeJson } from "../../src/themes/themeJson";
import { createContentRepository } from "../../src/repository/contentRepository";
import { createEncounterRepository } from "../../src/repository/encounterRepository";
import { createFactionRepository } from "../../src/repository/factionRepository";
import { createGenerationProfileRepository } from "../../src/repository/generationProfileRepository";
import { createPieceRepository } from "../../src/repository/pieceRepository";
import { createRoomThemeRepository } from "../../src/repository/roomThemeRepository";
import { createThemeRepository } from "../../src/repository/themeRepository";

export const contentPackCases = [
  { folder: "core-fantasy", tag: "core", profile: "exploration", counts: [16, 55, 7, 0, 0, 1, 1], rooms: 5, factions: 0, encounters: 0 },
  { folder: "classic-dungeon", tag: "classic", profile: "small", counts: [0, 10, 6, 0, 7, 1, 2], rooms: 6, factions: 0, encounters: 4 },
  { folder: "ancient-ruins", tag: "ancient-ruins", profile: "small", counts: [0, 10, 6, 2, 7, 1, 2], rooms: 5, factions: 0, encounters: 5 },
  { folder: "faction-fortress", tag: "faction-fortress", profile: "rivals", counts: [0, 9, 7, 4, 7, 1, 2], rooms: 7, factions: 3, encounters: 7 },
] as const;
export type ContentPackCase = (typeof contentPackCases)[number];
export const contentPackRoot = new URL("../../public/samples/content-packs/", import.meta.url);
export const packRunOptions = {
  clock: () => "2026-12-06T00:00:00.000Z",
  idFactory: (kind: string, key: string) =>
    `pack-${kind}-${Buffer.from(key).toString("hex").slice(0, 85)}`,
};

export async function readPack(spec: ContentPackCase) {
  const root = new URL(`${spec.folder}/`, contentPackRoot);
  const text = (file: string) => readFile(new URL(file, root), "utf8");
  const pieceFiles = spec.counts[0] ? await readdir(new URL("pieces/", root)) : [];
  const pieces = await Promise.all(pieceFiles.map(async (file) => {
    const json = await text(`pieces/${file}`);
    assert.ok(Buffer.byteLength(json) <= 1_000_000, file);
    rejectDuplicateJsonKeys(json);
    return parsePieceImport(JSON.parse(json));
  }));
  const [contents, rooms, factions, encounters, themes, profiles, recipeJson, map] = await Promise.all([
    text("contents.json").then(parseContentJson),
    text("room-themes.json").then(parseRoomThemeJson),
    spec.counts[3] ? text("factions.json").then(parseFactionJson) : [],
    spec.counts[4] ? text("encounters.json").then(parseEncounterJson) : [],
    text("dungeon-themes.json").then(parseThemeJson),
    text("profiles.json").then(parseProfileJson),
    text("recipe.json"),
    text("map.svg"),
  ]);
  const libraries = [pieces, contents, rooms, factions, encounters, themes, profiles];
  assert.deepEqual(libraries.map(library => library.length), [...spec.counts]);
  const ids = libraries.flat().map(value => value.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.every(id => id.startsWith(`fantasy-${spec.tag}-`)));
  const [theme] = themes;
  assert.ok(theme);
  return { pieces, contents, rooms, factions, encounters, theme, profiles, recipeJson, map };
}
export type ContentPackFiles = Awaited<ReturnType<typeof readPack>>;
export async function importPack(database: DungeonDB, files: ContentPackFiles) {
  await createPieceRepository(database).importAll(files.pieces);
  return {
    contents: await createContentRepository(database).saveMany(files.contents, "skip"),
    rooms: await createRoomThemeRepository(database).saveMany(files.rooms, "skip"),
    factions: await createFactionRepository(database).saveMany(files.factions, "skip"),
    encounters: await createEncounterRepository(database).saveMany(files.encounters, "skip"),
    themes: await createThemeRepository(database).saveMany([files.theme], "skip"),
    profiles: await createGenerationProfileRepository(database).saveMany(files.profiles, "skip"),
  };
}
