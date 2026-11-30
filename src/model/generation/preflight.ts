import type { Diagnostic } from "../diagnostic";
import type { ContentDefinition, ContentKind } from "../content";
import { CONTENT_KINDS } from "../content";
import type { Piece, Rotation } from "../types";
import type { RoomTheme } from "../roomTheme";
import type { FactionDefinition } from "../faction";
import type { EncounterTemplate } from "../encounter/template";
import { resolveRoomTheme } from "../roomThemeResolver";
import { resolveFaction } from "../factionResolver";
import { resolveEncounter } from "../encounter/resolver";
import {
  resolveRoomThemeSelection,
  resolveFactionSelection,
  resolveEncounterSelection,
  resolveDungeonThemeSelection,
} from "../themeSelection";
import type { DefinitionWeight, IntegerRange } from "./profile";
import { GENERATION_LIMITS } from "./profile";
import type { GenerationInputSnapshot } from "./snapshot";
import { compareIds, deepFreeze } from "./canonical";
import { pieceBounds } from "../../utils/geometry";

export type Feasibility =
  | "INVALID"
  | "PROVEN_IMPOSSIBLE"
  | "READY_FOR_SEARCH"
  | "NOT_EVALUATED";
export interface GenerationDiagnostic extends Omit<Diagnostic, "context"> {
  stage: "input-preparation" | "preflight" | "room-composition" | "dungeon-graph" | "room-placement" | "corridor-generation" | "faction-generation" | "encounter-entity-generation" | "scenario-generation" | "integrated-generation";
  state: Feasibility;
  context?: Record<string, string | number>;
}
export interface WeightedDefinition<T> {
  definition: T;
  weight: number;
}
export interface GenerationPieceCandidate extends WeightedDefinition<Piece> {
  rotations: Rotation[];
}
export interface GenerationRoomMaterials {
  pieces: GenerationPieceCandidate[];
  contents: Record<ContentKind, WeightedDefinition<ContentDefinition>[]>;
  requiredContents: ReturnType<typeof resolveRoomTheme>["requiredContents"];
}
export type GenerationRoomCandidate = GenerationRoomMaterials & {
  minCount: number;
  maxCount: number;
  weight: number;
} & ({ kind: "themed"; theme: RoomTheme } | { kind: "unthemed" });
export interface GenerationCandidates {
  rooms: GenerationRoomCandidate[];
  factions: (WeightedDefinition<FactionDefinition> & {
    resolution: ReturnType<typeof resolveFaction>;
  })[];
  encounters: (WeightedDefinition<EncounterTemplate> & {
    staticResolution: ReturnType<typeof resolveEncounter>;
  })[];
}
export interface GenerationPreflight {
  diagnostics: GenerationDiagnostic[];
  candidates: GenerationCandidates;
  effectiveRoomCount: IntegerRange;
  requiredRoomCount: number;
}
const weightFor = (
  id: string,
  overrides: readonly DefinitionWeight[],
  fallback: number,
) => overrides.find((w) => w.definitionId === id)?.weight ?? fallback;

/** Necessary conditions only. This deliberately contains no graph/placement/role search. */
export function preflightGeneration(
  snapshot: GenerationInputSnapshot,
): GenerationPreflight {
  const s = snapshot.effectiveSettings,
    theme = snapshot.dungeonThemeSnapshot,
    diagnostics: GenerationDiagnostic[] = [];
  const report = (
    code: string,
    message: string,
    severity: GenerationDiagnostic["severity"] = "warning",
    state: Feasibility = "INVALID",
    context?: GenerationDiagnostic["context"],
  ) => {
    diagnostics.push({
      code,
      message,
      severity,
      state,
      stage: "preflight",
      category:
        state === "NOT_EVALUATED"
          ? "evaluation"
          : code.startsWith("MISSING")
            ? "reference"
            : "condition",
      ...(context ? { context } : {}),
    });
  };
  const impossible = (
    code: string,
    message: string,
    context?: GenerationDiagnostic["context"],
  ) => report(code, message, "error", "PROVEN_IMPOSSIBLE", context);
  const totalWeight = (
    values: readonly { weight: number }[],
    label: string,
  ) => {
    const total = values.reduce((n, v) => n + v.weight, 0);
    if (total > GENERATION_LIMITS.weight)
      report(
        "TOTAL_WEIGHT_OVERFLOW",
        `${label}の適格候補の合計重みが2^32を超えています。`,
        "error",
      );
    return total;
  };
  const unresolved = (
    values: readonly DefinitionWeight[],
    library: readonly { id: string }[],
    kind: string,
  ) => {
    for (const v of values)
      if (!library.some((d) => d.id === v.definitionId))
        report(
          `MISSING_${kind}`,
          `${kind}の重み参照「${v.definitionId}」が未解決です。`,
          "warning",
          "INVALID",
          { definitionId: v.definitionId },
        );
  };
  unresolved(s.placement.pieceWeights, snapshot.pieces, "PIECE");
  unresolved(s.factions.factionWeights, snapshot.factions, "FACTION");
  unresolved(s.encounters.encounterWeights, snapshot.encounters, "ENCOUNTER");
  unresolved(s.contents.contentWeights, snapshot.contents, "CONTENT");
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
  const materials = (room?: RoomTheme): GenerationRoomMaterials => {
    const result = resolveRoomTheme({
      dungeonTheme: theme,
      roomTheme: room,
      pieces: snapshot.pieces,
      contents: snapshot.contents,
    });
    const pieces = result.pieceCandidates
      .map((v) => ({
        definition: v.piece,
        weight: weightFor(
          v.piece.id,
          s.placement.pieceWeights,
          s.placement.defaultPieceWeight,
        ),
        rotations: v.rotations.filter(
          (r) =>
            s.placement.allowedRotations.includes(r) &&
            pieceBounds(v.piece, r).w <= s.scale.maxMapWidthCells &&
            pieceBounds(v.piece, r).h <= s.scale.maxMapHeightCells,
        ),
      }))
      .filter((v) => v.rotations.length && v.weight > 0);
    totalWeight(pieces, room?.name ?? "未設定部屋のPiece");
    const contents = Object.fromEntries(
      CONTENT_KINDS.map((kind) => {
        const values = result.contentCandidates[kind].map((definition) => ({
          definition,
          weight: weightFor(
            definition.id,
            s.contents.contentWeights,
            s.contents.optionalContentsByKind[kind].defaultWeight,
          ),
        }));
        if (
          s.contents.generateOptionalContents &&
          s.contents.optionalContentsByKind[kind].enabled &&
          s.contents.optionalContentsByKind[kind].chancePerRoom > 0
        ) {
          const total = totalWeight(
            values,
            `${room?.name ?? "未設定部屋"}の${kind}`,
          );
          if (!total)
            report(
              values.length ? "ZERO_TOTAL_WEIGHT" : "EMPTY_OPTIONAL_CONTENT",
              `${room?.name ?? "未設定部屋"}: ${kind}の任意配置候補がありません。`,
            );
        }
        return [kind, values.filter((v) => v.weight > 0)];
      }),
    ) as GenerationRoomMaterials["contents"];
    // Required contents ignore optional generation weights and its enable flag.
    for (const w of result.warnings)
      if (w.scope !== "required")
        report(
          `MATERIAL_${w.code}`,
          `${room?.name ?? "未設定部屋"}: ${w.message}`,
          "warning",
          "INVALID",
          w.id ? { definitionId: w.id } : undefined,
        );
    return { pieces, contents, requiredContents: result.requiredContents };
  };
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
  const adjacency = s.roomComposition.adjacencyRules,
    findRoom = (id: string) =>
      rooms.find((r) => r.kind === "themed" && r.theme.id === id);
  for (const r of adjacency) {
    const source = findRoom(r.sourceRoomThemeId),
      target = findRoom(r.targetRoomThemeId),
      mandatorySource =
        (rules.find((v) => v.roomThemeId === r.sourceRoomThemeId)?.minCount ??
          0) > 0;
    for (const id of new Set([r.sourceRoomThemeId, r.targetRoomThemeId]))
      if (!snapshot.roomThemes.some((t) => t.id === id))
        report(
          "MISSING_ROOM_THEME",
          `隣接規則のRoom Theme「${id}」は未解決です。`,
          r.relation === "required" && mandatorySource ? "error" : "warning",
          "INVALID",
          { ruleId: r.id },
        );
    if (r.relation !== "required") continue;
    const pair = JSON.stringify(
      [r.sourceRoomThemeId, r.targetRoomThemeId].sort(compareIds),
    );
    if (
      adjacency.some(
        (a) =>
          a.relation === "forbidden" &&
          JSON.stringify(
            [a.sourceRoomThemeId, a.targetRoomThemeId].sort(compareIds),
          ) === pair,
      )
    )
      report(
        "CONFLICTING_ADJACENCY_RULE",
        "同じ部屋テーマの組み合わせに隣接必須と隣接禁止があります。",
        mandatorySource ? "error" : "warning",
        mandatorySource ? "PROVEN_IMPOSSIBLE" : "NOT_EVALUATED",
        { ruleId: r.id },
      );
    if (
      mandatorySource &&
      (!source ||
        !target ||
        target.maxCount < (r.sourceRoomThemeId === r.targetRoomThemeId ? 2 : 1))
    )
      impossible(
        "ADJACENCY_TARGET_UNAVAILABLE",
        "必須部屋の隣接先となる別の部屋を確保できません。",
        { ruleId: r.id },
      );
  }
  for (const rule of rules.filter((r) => r.minCount > 0)) {
    const requiredNeighbors = new Set(
      adjacency
        .filter(
          (r) =>
            r.relation === "required" &&
            r.sourceRoomThemeId === rule.roomThemeId,
        )
        .map((r) => r.targetRoomThemeId),
    );
    if (requiredNeighbors.size > s.topology.maxRoomDegree)
      impossible(
        "ADJACENCY_DEGREE_OVERFLOW",
        "必須部屋が必要とする異なる隣接先の数が最大接続次数を超えています。",
        { roomThemeId: rule.roomThemeId },
      );
  }
  const { topology: t } = s,
    tw = t.connectionTypeWeights;
  totalWeight(
    Object.values(tw).map((weight) => ({ weight })),
    "接続種別",
  );
  const possibleCounts: number[] = [];
  for (
    let n = effectiveRoomCount.min;
    n <= Math.min(effectiveRoomCount.max, capacity);
    n++
  ) {
    const maxEdges = Math.min(
      (n * (n - 1)) / 2,
      Math.floor((n * t.maxRoomDegree) / 2),
    );
    if (
      (n < 3 || t.maxRoomDegree >= 2) &&
      (n === 1 || tw.corridor + tw.door > 0) &&
      n - 1 + t.additionalConnectionCount.min <= maxEdges
    )
      possibleCounts.push(n);
  }
  if (!possibleCounts.length)
    impossible(
      "INVALID_GRAPH_CONSTRAINT",
      "部屋数・最大次数・追加接続数・通常接続の重みに、連結な単純グラフを満たす組み合わせがありません。",
    );
  else if (
    possibleCounts.length <
    Math.min(effectiveRoomCount.max, capacity) - effectiveRoomCount.min + 1
  )
    report(
      "GRAPH_RANGE_RESTRICTED",
      "部屋数範囲の一部はグラフの必要条件を満たしません。探索時の判定が必要です。",
      "warning",
      "NOT_EVALUATED",
    );
  if (
    possibleCounts.some(
      (n) =>
        n - 1 + t.additionalConnectionCount.max >
        Math.min((n * (n - 1)) / 2, Math.floor((n * t.maxRoomDegree) / 2)),
    )
  )
    report(
      "ADDITIONAL_CONNECTION_RANGE_RESTRICTED",
      "追加接続数範囲の一部は部屋数と最大次数の上限を超えます。探索時の判定が必要です。",
      "warning",
      "NOT_EVALUATED",
    );
  if (
    (t.style === "linear" && t.additionalConnectionCount.min > 0) ||
    (t.style === "loop-rich" && !t.additionalConnectionCount.max) ||
    (t.style === "hub-and-spoke" &&
      t.maxRoomDegree < effectiveRoomCount.min - 1)
  )
    report(
      "SOFT_TOPOLOGY_CONFLICT",
      "構造の好みを数値条件内で十分に実現できない可能性があります。",
      "warning",
      "NOT_EVALUATED",
    );
  const minimumCells = rooms.length
    ? Math.min(
        ...rooms.map((r) =>
          Math.min(...r.pieces.map((p) => p.definition.cells.length)),
        ),
      ) * effectiveRoomCount.min
    : 0;
  if (
    minimumCells >
    Math.min(
      s.scale.maxTotalOccupiedRoomCells ?? Infinity,
      s.scale.maxMapWidthCells * s.scale.maxMapHeightCells,
    )
  )
    impossible(
      "ROOM_AREA_OVERFLOW",
      "最小限の部屋床セル数がマップまたは床セル上限を超えます。",
    );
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
  report(
    "GENERATION_FEASIBILITY_NOT_EVALUATED",
    "隣接規則の同時成立、物理配置、間隔、接続口、通路長・合流、勢力領域、EncounterのRoom Theme・Role・支配状態・接続条件、配置後のEntity上限は後続の探索で評価します。",
    "info",
    "NOT_EVALUATED",
  );
  if (!diagnostics.some((d) => d.severity === "error"))
    report(
      "READY_FOR_SEARCH",
      "既知の事前条件を満たしています。ダンジョンの生成成功を保証するものではありません。",
      "info",
      "READY_FOR_SEARCH",
    );
  // Stable diagnostic and candidate order is part of this generator version.
  diagnostics.sort((a, b) =>
    compareIds(
      `${a.code}:${JSON.stringify(a.context ?? {})}:${a.message}`,
      `${b.code}:${JSON.stringify(b.context ?? {})}:${b.message}`,
    ),
  );
  return deepFreeze({
    diagnostics,
    candidates: { rooms, factions, encounters },
    effectiveRoomCount,
    requiredRoomCount,
  });
}
