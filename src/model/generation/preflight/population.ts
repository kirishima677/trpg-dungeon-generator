import { resolveFaction } from '../../factionResolver';
import { resolveEncounter } from '../../encounter/resolver';
import { resolveFactionSelection, resolveEncounterSelection, resolveDungeonThemeSelection } from '../../themeSelection';
import type { GenerationInputSnapshot } from '../snapshot';
import type { GenerationCandidates, GenerationRoomCandidate } from './types';
import type { PreflightReporter } from './diagnostics';
import { weightFor } from './selection';

export function buildFactionCandidates(
  snapshot: GenerationInputSnapshot,
  rooms: GenerationRoomCandidate[],
  reporter: PreflightReporter,
): GenerationCandidates['factions'] {
  const s = snapshot.effectiveSettings, theme = snapshot.dungeonThemeSnapshot;
  const { report, impossible, totalWeight } = reporter;
  let factions: GenerationCandidates["factions"] = [];
  if (s.factions.enabled) {
    const selection = theme
      ? resolveFactionSelection(theme.factionSelection, snapshot.factions)
      : { candidates: snapshot.factions, warnings: [] };
    selection.warnings.forEach((w) =>
      report(`FACTION_SELECTION_${w.code}`, w.message),
    );
    factions = selection.candidates
      .map((definition) => {
        const resolution = resolveFaction(
          definition,
          snapshot.contents,
          snapshot.roomThemes,
          theme,
        );
        for (const message of resolution.warnings)
          report(
            "FACTION_MATERIAL_WARNING",
            `${definition.name}: ${message}`,
            "warning",
            "INVALID",
            { factionId: definition.id },
          );
        if (
          !resolution.roomThemes.some((t) =>
            rooms.some((r) => r.kind === "themed" && r.theme.id === t.id),
          )
        )
          report(
            "FACTION_ROOM_THEME_UNAVAILABLE",
            `${definition.name}: 利用可能な推奨Room Themeがありません。`,
            "warning",
            "NOT_EVALUATED",
            { factionId: definition.id },
          );
        return {
          definition,
          weight: weightFor(
            definition.id,
            s.factions.factionWeights,
            s.factions.defaultFactionWeight,
          ),
          resolution,
        };
      })
      .filter((v) => v.weight > 0);
    const total = totalWeight(factions, "Faction");
    if (factions.length < s.factions.factionCount.min)
      impossible(
        total ? "INSUFFICIENT_FACTION_CANDIDATES" : "ZERO_TOTAL_WEIGHT",
        "必要な異なるFaction定義の数を確保できません。",
      );
    if (!s.factions.allowUnclaimedRooms && s.factions.factionCount.max === 0)
      impossible(
        "UNCLAIMED_ROOMS_FORBIDDEN",
        "勢力数0で未支配部屋を禁止することはできません。",
      );
  }
  return factions;
}
export function buildEncounterCandidates(
  snapshot: GenerationInputSnapshot,
  reporter: PreflightReporter,
): GenerationCandidates['encounters'] {
  const s = snapshot.effectiveSettings, theme = snapshot.dungeonThemeSnapshot;
  const { report, totalWeight } = reporter;
  let encounters: GenerationCandidates["encounters"] = [];
  if (s.encounters.enabled && s.encounters.roomEncounterChance > 0) {
    const selection = theme
      ? resolveEncounterSelection(theme.encounterSelection, snapshot.encounters)
      : { candidates: snapshot.encounters, warnings: [] };
    selection.warnings.forEach((w) =>
      report(`ENCOUNTER_SELECTION_${w.code}`, w.message),
    );
    for (const definition of selection.candidates) {
      const a = definition.applicability;
      const themeMatches = theme
        ? resolveDungeonThemeSelection(a.dungeonThemeSelection, [theme])
          .candidates.length > 0
        : a.dungeonThemeSelection.mode === "all" &&
        !a.dungeonThemeSelection.excludeDungeonThemeIds.length &&
        !a.dungeonThemeSelection.tags.noneOf.length;
      if (!themeMatches) continue;
      const staticResolution = resolveEncounter(
        definition,
        undefined,
        [],
        snapshot.contents,
      );
      const invalidRequired = staticResolution.entries.some(
        (e) => e.entry.required && !e.candidates.length,
      );
      if (invalidRequired) {
        report(
          "ENCOUNTER_REQUIRED_CONTENT_UNAVAILABLE",
          `${definition.name}: 必須Entryの参照を解決できません。`,
          "warning",
          "INVALID",
          { encounterId: definition.id },
        );
        continue;
      }
      encounters.push({
        definition,
        weight: weightFor(
          definition.id,
          s.encounters.encounterWeights,
          s.encounters.defaultEncounterWeight,
        ),
        staticResolution,
      });
    }
    encounters = encounters.filter((v) => v.weight > 0);
    if (!totalWeight(encounters, "Encounter"))
      report("ZERO_TOTAL_WEIGHT", "有効なEncounter候補の合計重みが0です。任意Encounter枠はスキップされます。", "warning", "NOT_EVALUATED");
    if (
      !s.encounters.allowRepeatedTemplates &&
      encounters.length < s.encounters.encountersPerSelectedRoom.min
    )
      report(
        "INSUFFICIENT_ENCOUNTER_CANDIDATES",
        "同じ部屋の希望Encounter数に対して候補が不足しています。任意枠の不足を記録します。",
        "warning", "NOT_EVALUATED",
      );
  }
  return encounters;
}
