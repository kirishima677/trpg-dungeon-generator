import { useCallback, useEffect, useRef, useState } from "react";
import { db } from "../../db";
import { DEFAULT_PIECES } from "../../model/pieceLibrary";
import type { GenerationMaterials } from "./ProfileFields";
import type { DungeonTheme } from "../../model/dungeonTheme";
import { THEME_CHANNEL } from "../../themes/themeEvents";
import { ROOM_THEME_CHANNEL } from "../../themes/roomThemeEvents";
import { FACTION_CHANNEL } from "../../factions/factionEvents";
import { ENCOUNTER_CHANNEL } from "../../encounters/encounterEvents";
import { CONTENT_CHANNEL } from "../../content/contentEvents";
import { PIECE_CHANNEL } from "../../editor/pieces/pieceEvents";
export interface GenerationMaterialList extends GenerationMaterials {
  dungeonThemes: DungeonTheme[];
}
export const readGenerationMaterialList =
  async (): Promise<GenerationMaterialList> =>
    db.transaction(
      "r",
      [
        db.pieceLibrary,
        db.contentDefinitions,
        db.dungeonThemes,
        db.roomThemes,
        db.factionDefinitions,
        db.encounterTemplates,
      ],
      async () => {
        const [
          pieces,
          contents,
          dungeonThemes,
          roomThemes,
          factions,
          encounters,
        ] = await Promise.all([
          db.pieceLibrary.toArray(),
          db.contentDefinitions.toArray(),
          db.dungeonThemes.toArray(),
          db.roomThemes.toArray(),
          db.factionDefinitions.toArray(),
          db.encounterTemplates.toArray(),
        ]);
        return {
          pieces: [...DEFAULT_PIECES, ...pieces],
          contents,
          dungeonThemes,
          roomThemes,
          factions,
          encounters,
        };
      },
    );
export function useGenerationMaterials(read = readGenerationMaterialList) {
  const [values, setValues] = useState<GenerationMaterialList>({
      pieces: [],
      contents: [],
      dungeonThemes: [],
      roomThemes: [],
      factions: [],
      encounters: [],
    }),
    [error, setError] = useState(""),
    [ready, setReady] = useState(false),
    version = useRef(0);
  const reload = useCallback(async () => {
    const ticket = ++version.current;
    try {
      const result = await read();
      if (ticket === version.current) {
        setValues(result);
        setReady(true);
        setError("");
      }
    } catch (e) {
      if (ticket === version.current) setError((e as Error).message);
    }
  }, [read]);
  useEffect(() => {
    void reload();
    const channels: BroadcastChannel[] = [];
    for (const name of [
      THEME_CHANNEL,
      ROOM_THEME_CHANNEL,
      FACTION_CHANNEL,
      ENCOUNTER_CHANNEL,
      CONTENT_CHANNEL,
      PIECE_CHANNEL,
    ])
      try {
        const c = new BroadcastChannel(name);
        c.onmessage = () => {
          void reload();
        };
        channels.push(c);
      } catch {
        /* Focus refresh remains available. */
      }
    const focus = () => {
      void reload();
    };
    window.addEventListener("focus", focus);
    return () => {
      version.current++;
      channels.forEach((c) => c.close());
      window.removeEventListener("focus", focus);
    };
  }, [reload]);
  return { values, error, ready, reload };
}
