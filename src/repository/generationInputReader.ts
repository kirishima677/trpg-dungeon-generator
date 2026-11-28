import { db } from "../db";
import type { DungeonDB } from "../db/db";
import type { GenerationInputReader } from "../model/generation/request";
import {
  GENERATION_PRESETS,
  GENERATION_LIMITS,
} from "../model/generation/profile";
import type { GenerationProfile } from "../model/generation/profile";
import { DEFAULT_PIECES } from "../model/pieceLibrary";
import { GenerationInputError } from "../model/generation/errors";

export function createGenerationInputReader(
  database: DungeonDB = db,
  previewProfile?: GenerationProfile,
): GenerationInputReader {
  return {
    async read(request) {
      return database.transaction(
        "r",
        [
          database.generationProfiles,
          database.dungeonThemes,
          database.pieceLibrary,
          database.contentDefinitions,
          database.roomThemes,
          database.factionDefinitions,
          database.encounterTemplates,
        ],
        async () => {
          const counts = await Promise.all([
            database.pieceLibrary.count(),
            database.contentDefinitions.count(),
            database.roomThemes.count(),
            database.factionDefinitions.count(),
            database.encounterTemplates.count(),
          ]);
          const maxima = [
            GENERATION_LIMITS.pieces - DEFAULT_PIECES.length,
            GENERATION_LIMITS.contents,
            GENERATION_LIMITS.roomThemes,
            GENERATION_LIMITS.factions,
            GENERATION_LIMITS.encounters,
          ];
          if (counts.some((count, i) => count > maxima[i]))
            throw new GenerationInputError(
              "SNAPSHOT_SIZE_LIMIT_EXCEEDED",
              "Snapshot対象のライブラリ件数が上限を超えています。素材を整理してください。",
            );
          const [
            storedProfile,
            dungeonTheme,
            userPieces,
            contents,
            roomThemes,
            factions,
            encounters,
          ] = await Promise.all([
            database.generationProfiles.get(request.generationProfileId),
            request.dungeonThemeId
              ? database.dungeonThemes.get(request.dungeonThemeId)
              : Promise.resolve(undefined),
            database.pieceLibrary.toArray(),
            database.contentDefinitions.toArray(),
            database.roomThemes.toArray(),
            database.factionDefinitions.toArray(),
            database.encounterTemplates.toArray(),
          ]);
          const builtin = GENERATION_PRESETS.find(
            (p) => p.id === request.generationProfileId,
          );
          if (builtin && storedProfile)
            throw new Error("標準生成設定と保存済み設定のIDが衝突しています。");
          const profile =
            previewProfile?.id === request.generationProfileId
              ? previewProfile
              : (builtin ?? storedProfile);
          if (!profile)
            throw new GenerationInputError(
              "MISSING_PROFILE",
              "指定した生成設定は削除されています。",
            );
          if (request.dungeonThemeId && !dungeonTheme)
            throw new GenerationInputError(
              "MISSING_DUNGEON_THEME",
              "指定したDungeon Themeは削除されています。",
            );
          return {
            profile: structuredClone(profile),
            ...(dungeonTheme ? { dungeonTheme } : {}),
            pieces: [...structuredClone(DEFAULT_PIECES), ...userPieces],
            contents,
            roomThemes,
            factions,
            encounters,
          };
        },
      );
    },
  };
}
export const generationInputReader = createGenerationInputReader();
