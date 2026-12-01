import { resolveRoomThemeSelection } from '../../themeSelection';
import type { RoomTheme } from '../../roomTheme';
import type { GenerationInputSnapshot } from '../snapshot';
import type { GenerationRoomCandidate } from './types';
import type { PreflightReporter } from './diagnostics';
import { resolveRoomMaterials } from './materials';

export function buildRoomCandidates(
  snapshot: GenerationInputSnapshot,
  reporter: PreflightReporter,
) {
  const s = snapshot.effectiveSettings, theme = snapshot.dungeonThemeSnapshot;
  const { report, impossible, totalWeight } = reporter;
  const selection = theme
    ? resolveRoomThemeSelection(theme.roomThemeSelection, snapshot.roomThemes)
    : { candidates: snapshot.roomThemes, warnings: [] };
  for (const w of selection.warnings)
    report(
      `ROOM_SELECTION_${w.code}`,
      w.message,
      "warning",
      "INVALID",
      w.id ? { definitionId: w.id } : undefined,
    );
  const rules = s.roomComposition.roomThemeRules,
    requiredRoomCount = rules.reduce((n, r) => n + r.minCount, 0);
  const effectiveRoomCount = {
    min: Math.max(s.scale.roomCount.min, requiredRoomCount),
    max: s.scale.roomCount.max,
  };
  if (requiredRoomCount > effectiveRoomCount.max)
    impossible(
      "REQUIRED_ROOM_COUNT_OVERFLOW",
      "必須部屋数が全体の最大部屋数を超えています。",
    );
  else if (requiredRoomCount > s.scale.roomCount.min)
    report(
      "EFFECTIVE_ROOM_MINIMUM",
      `必須部屋数に合わせて最小部屋数を${requiredRoomCount}にします。`,
      "info",
      "READY_FOR_SEARCH",
    );
  for (const rule of rules) {
    const exists = snapshot.roomThemes.some((t) => t.id === rule.roomThemeId),
      eligible = selection.candidates.some((t) => t.id === rule.roomThemeId);
    if (!exists || !eligible)
      report(
        !exists ? "MISSING_ROOM_THEME" : "REQUIRED_ROOM_THEME_EXCLUDED",
        `Room Theme「${rule.roomThemeId}」は${exists ? "Dungeon Themeの候補外" : "未解決"}です。`,
        rule.minCount ? "error" : "warning",
        rule.minCount ? "PROVEN_IMPOSSIBLE" : "INVALID",
        { roomThemeId: rule.roomThemeId },
      );
  }
  const materials = (room?: RoomTheme) => resolveRoomMaterials(snapshot, reporter, room);
  const rooms: GenerationRoomCandidate[] = [];
  // Zero-weight targets may be forced by required adjacency in composition.
  const dependencyTargets = new Set(
    s.roomComposition.adjacencyRules
      .filter((r) => r.relation === "required")
      .map((r) => r.targetRoomThemeId),
  );
  for (const room of selection.candidates) {
    const rule = rules.find((r) => r.roomThemeId === room.id),
      minCount = rule?.minCount ?? 0,
      maxCount = Math.min(
        rule?.maxCount ?? effectiveRoomCount.max,
        effectiveRoomCount.max,
      ),
      weight = rule?.weight ?? s.roomComposition.defaultRoomThemeWeight;
    if (!maxCount || (!weight && !minCount && !dependencyTargets.has(room.id)))
      continue;
    const m = materials(room),
      badRequired = m.requiredContents.filter(
        (r) => r.status !== "resolved" || r.conflict,
      );
    if (!m.pieces.length || badRequired.length) {
      report(
        !m.pieces.length
          ? "REQUIRED_ROOM_THEME_WITHOUT_PIECE"
          : "REQUIRED_CONTENT_UNAVAILABLE",
        `Room Theme「${room.name}」は${!m.pieces.length ? "適格なPiece" : "条件に合う必須Content"}がありません。`,
        minCount ? "error" : "warning",
        minCount ? "PROVEN_IMPOSSIBLE" : "INVALID",
        { roomThemeId: room.id },
      );
      continue;
    }
    rooms.push({
      kind: "themed",
      theme: room,
      minCount,
      maxCount,
      weight,
      ...m,
    });
  }
  if (
    s.roomComposition.allowUnthemedRooms &&
    s.roomComposition.unthemedRoomWeight > 0
  ) {
    const m = materials();
    if (m.pieces.length)
      rooms.push({
        kind: "unthemed",
        minCount: 0,
        maxCount: effectiveRoomCount.max,
        weight: s.roomComposition.unthemedRoomWeight,
        ...m,
      });
    else
      report(
        "MISSING_PIECE",
        "Room Theme未設定部屋に適格なPieceがありません。",
      );
  }
  const roomTotal = totalWeight(rooms, "Room Theme（未設定部屋を含む）");
  const capacity = rooms.reduce(
    (n, r) =>
      n +
      (r.weight > 0 ||
        (r.kind === "themed" && dependencyTargets.has(r.theme.id))
        ? r.maxCount
        : r.minCount),
    0,
  );
  if (capacity < effectiveRoomCount.min)
    impossible(
      !roomTotal && requiredRoomCount < effectiveRoomCount.min
        ? "ZERO_TOTAL_WEIGHT"
        : "INSUFFICIENT_ROOM_CANDIDATES",
      "適格な部屋候補の出現数上限では必要な部屋数を満たせません。",
    );
  else if (capacity < effectiveRoomCount.max)
    report(
      "COMPOSITION_RANGE_RESTRICTED",
      "部屋構成の出現数上限によって、部屋数範囲の一部は選べません。",
      "warning",
      "NOT_EVALUATED",
    );
  return { rooms, effectiveRoomCount, requiredRoomCount, capacity };
}
export type PreflightRooms = ReturnType<typeof buildRoomCandidates>;
