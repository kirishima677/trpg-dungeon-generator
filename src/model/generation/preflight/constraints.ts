import { compareIds } from '../canonical';
import type { GenerationInputSnapshot } from '../snapshot';
import type { PreflightReporter } from './diagnostics';
import type { PreflightRooms } from './rooms';

function checkAdjacency(
  snapshot: GenerationInputSnapshot,
  result: PreflightRooms,
  reporter: PreflightReporter,
): void {
  const s = snapshot.effectiveSettings, rules = s.roomComposition.roomThemeRules, { rooms } = result;
  const { report, impossible } = reporter;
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
}
function checkTopology(
  s: GenerationInputSnapshot['effectiveSettings'],
  result: PreflightRooms,
  reporter: PreflightReporter,
): void {
  const { capacity, effectiveRoomCount } = result;
  const { report, impossible, totalWeight } = reporter;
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
}
function checkRoomArea(
  s: GenerationInputSnapshot['effectiveSettings'],
  result: PreflightRooms,
  reporter: PreflightReporter,
): void {
  const { rooms, effectiveRoomCount } = result;
  const { impossible } = reporter;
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
}
/** Ordered necessary conditions; none is a proof that the later search will succeed. */
export function checkPreflightConstraints(
  snapshot: GenerationInputSnapshot,
  result: PreflightRooms,
  reporter: PreflightReporter,
): void {
  checkAdjacency(snapshot, result, reporter);
  checkTopology(snapshot.effectiveSettings, result, reporter);
  checkRoomArea(snapshot.effectiveSettings, result, reporter);
}
