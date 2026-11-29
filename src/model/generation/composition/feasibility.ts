import type { GenerationContext } from "../context";
import type { CompositionSlot } from "./state";
import type { CompositionModel } from "./candidates";
import { summarizeCapabilities, themePairKey } from "./candidates";
import type {
  CompositionIssue,
  CompositionTopologyFeasibility,
  PlannedPieceCandidate,
  PlannedRoomCapabilities,
} from "./types";
import { CompositionRun } from "./runtime";
export interface CompositionEvaluation {
  pieces: PlannedPieceCandidate[][];
  capabilities: PlannedRoomCapabilities[];
  minimumDegrees: number[];
  topology: CompositionTopologyFeasibility;
}
export const roomKey = (index: number) =>
  `room-${String(index + 1).padStart(4, "0")}`;
type EvaluationResult =
  | { valid: true; evaluation: CompositionEvaluation }
  | { valid: false; issue: CompositionIssue };

/** Optimistic necessary conditions. This does not choose any actual graph edge. */
export function evaluateComposition(
  context: GenerationContext,
  model: CompositionModel,
  slots: readonly CompositionSlot[],
  run: CompositionRun,
): EvaluationResult {
  const n = slots.length,
    s = context.settings;
  if (n !== model.roomCount)
    return {
      valid: false,
      issue: {
        code: "COMPOSITION_ROOM_COUNT_INFEASIBLE",
        message: "構成の部屋数が指定数と一致しません。",
      },
    };
  const neighbors: number[][] = Array.from({ length: n }, () => []),
    counts = new Map<string, number>(),
    positions = new Map<string, number[]>();
  let potentialEdgeCount = 0;
  for (let i = 0; i < n; i++) {
    run.tick();
    const id = slots[i].candidate.roomThemeId;
    if (id !== null) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
      const rows = positions.get(id) ?? [];
      rows.push(i);
      positions.set(id, rows);
    }
  }
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      run.tick();
      run.metrics.potentialEdgeEvaluations++;
      if (
        !model.forbiddenPairs.has(
          themePairKey(
            slots[i].candidate.roomThemeId,
            slots[j].candidate.roomThemeId,
          ),
        )
      ) {
        neighbors[i].push(j);
        neighbors[j].push(i);
        potentialEdgeCount++;
      }
    }
  if (n > 1) {
    const visited = new Set([0]),
      queue = [0];
    for (let p = 0; p < queue.length; p++)
      for (const j of neighbors[queue[p]]) {
        run.tick();
        if (!visited.has(j)) {
          visited.add(j);
          queue.push(j);
        }
      }
    if (visited.size !== n)
      return {
        valid: false,
        issue: {
          code: "COMPOSITION_POTENTIAL_GRAPH_DISCONNECTED",
          message: "隣接禁止条件によって潜在接続グラフが分断されています。",
        },
      };
  }
  const caps = slots.map((slot, i) =>
    Math.min(slot.candidate.capabilities.maxDegree, neighbors[i].length),
  );
  const minimumDegrees = slots.map(
    (slot) => slot.candidate.requiredTargets.size,
  );
  const pairs = new Map<
    string,
    { a: string; b: string; ab: boolean; ba: boolean }
  >();
  for (const rule of model.requiredRules) {
    run.tick();
    const a = countOf(rule.sourceRoomThemeId),
      b = countOf(rule.targetRoomThemeId);
    if (!a) continue;
    if (
      !b ||
      (rule.sourceRoomThemeId === rule.targetRoomThemeId && a < 2) ||
      model.forbiddenPairs.has(
        themePairKey(rule.sourceRoomThemeId, rule.targetRoomThemeId),
      )
    )
      return {
        valid: false,
        issue: {
          code: "COMPOSITION_ADJACENCY_TARGET_MISSING",
          message: "必須隣接を満たす別の部屋が存在しません。",
          context: { ruleId: rule.id },
        },
      };
    const key = themePairKey(rule.sourceRoomThemeId, rule.targetRoomThemeId);
    let pair = pairs.get(key);
    if (!pair) {
      pair = {
        a: rule.sourceRoomThemeId,
        b: rule.targetRoomThemeId,
        ab: false,
        ba: false,
      };
      pairs.set(key, pair);
    }
    if (pair.a === rule.sourceRoomThemeId) pair.ab = true;
    else pair.ba = true;
  }
  function countOf(id: string) {
    return counts.get(id) ?? 0;
  }
  let adjacencyEdges = 0;
  for (const pair of pairs.values()) {
    run.tick();
    if (pair.a === pair.b) {
      adjacencyEdges += Math.ceil(countOf(pair.a) / 2);
      continue;
    }
    const demand = Math.max(
      pair.ab ? countOf(pair.a) : 0,
      pair.ba ? countOf(pair.b) : 0,
    );
    adjacencyEdges += demand;
    // Incoming requirements can force a particular room's minimum degree. Keep
    // this associated with individual Piece choices before calculating area.
    for (const [target, source] of [
      [pair.a, pair.b],
      [pair.b, pair.a],
    ]) {
      const indices = positions.get(target) ?? [];
      let available = 0;
      const availablePerRoom: number[] = [];
      for (const i of indices) {
        run.tick(1 + slots[i].candidate.requiredTargets.size);
        const reserved = [...slots[i].candidate.requiredTargets].filter(
          (t) => t !== source,
        ).length;
        const capacity = Math.max(
          0,
          Math.min(caps[i] - reserved, countOf(source)),
        );
        available += capacity;
        availablePerRoom.push(capacity);
      }
      if (available < demand)
        return {
          valid: false,
          issue: {
            code: "COMPOSITION_INSUFFICIENT_CONNECTOR_CAPACITY",
            message: "隣接必須条件に必要な対象部屋の接続能力が不足しています。",
            context: { roomThemeId: target, required: demand, available },
          },
        };
      for (let k = 0; k < indices.length; k++) {
        run.tick();
        const i = indices[k],
          forced = Math.max(
            slots[i].candidate.requiredTargets.has(source) ? 1 : 0,
            demand - (available - availablePerRoom[k]),
          );
        // Sum disjoint target-theme demands; the baseline counts one for each
        // outgoing target, so only the additional forced endpoints are added.
        minimumDegrees[i] += Math.max(
          0,
          forced - (slots[i].candidate.requiredTargets.has(source) ? 1 : 0),
        );
      }
    }
  }
  const minimumRequiredEdges = Math.max(
      n - 1 + s.topology.additionalConnectionCount.min,
      adjacencyEdges,
    ),
    minimumNormalEndpoints = 2 * (n - 1),
    minimumRequiredEndpoints = 2 * minimumRequiredEdges;
  const availableEndpointUpperBound = caps.reduce((a, b) => a + b, 0);
  const normalCaps = slots.map((slot, i) =>
    Math.min(slot.candidate.capabilities.maxNormalDegree, neighbors[i].length),
  );
  const availableNormalEndpointUpperBound = normalCaps.reduce(
    (a, b) => a + b,
    0,
  );
  const additionalConnectionUpperBoundNecessary = Math.min(
    s.topology.additionalConnectionCount.max,
    potentialEdgeCount - (n - 1),
    Math.floor(availableEndpointUpperBound / 2) - (n - 1),
  );
  if (
    availableEndpointUpperBound < minimumRequiredEndpoints ||
    availableNormalEndpointUpperBound < minimumNormalEndpoints ||
    potentialEdgeCount < minimumRequiredEdges ||
    adjacencyEdges > n - 1 + s.topology.additionalConnectionCount.max
  )
    return {
      valid: false,
      issue: {
        code: "COMPOSITION_INSUFFICIENT_CONNECTOR_CAPACITY",
        message:
          "辺数・通常接続・隣接必須の必要条件を同時に満たす能力が不足しています。",
        context: {
          required: minimumRequiredEndpoints,
          available: availableEndpointUpperBound,
        },
      },
    };
  const pieces: PlannedPieceCandidate[][] = [],
    capabilities: PlannedRoomCapabilities[] = [];
  for (let i = 0; i < n; i++) {
    run.tick();
    // Other rooms' optimistic upper bounds can force a larger Piece here.
    minimumDegrees[i] = Math.max(
      n > 1 ? 1 : 0,
      minimumDegrees[i],
      minimumRequiredEndpoints - (availableEndpointUpperBound - caps[i]),
      minimumNormalEndpoints -
        (availableNormalEndpointUpperBound - normalCaps[i]),
    );
    const pool = slots[i].candidate.pieceCandidates
      .map((p) => {
        run.tick(1 + p.variants.length);
        return {
          ...p,
          variants: p.variants.filter(
            (v) =>
              Math.min(
                s.topology.maxRoomDegree,
                v.connectorCapacity,
                neighbors[i].length,
              ) >= minimumDegrees[i] &&
              (n === 1 || v.normalConnectorCapacity >= 1),
          ),
        };
      })
      .filter((p) => p.variants.length);
    if (!pool.length)
      return {
        valid: false,
        issue: {
          code: "COMPOSITION_INSUFFICIENT_CONNECTOR_CAPACITY",
          message: "部屋の最低必要次数を満たすPiece候補がありません。",
          context: { roomKey: roomKey(i), required: minimumDegrees[i] },
        },
      };
    pieces.push(pool);
    capabilities.push(
      summarizeCapabilities(
        pool,
        Math.min(s.topology.maxRoomDegree, neighbors[i].length),
      ),
    );
  }
  const area = capabilities.reduce((sum, c) => sum + c.minOccupiedCells, 0),
    entities = slots.reduce(
      (sum, r) => sum + r.candidate.requiredContents.length,
      0,
    );
  if (
    area >
    Math.min(
      s.scale.maxTotalOccupiedRoomCells ?? Infinity,
      s.scale.maxMapWidthCells * s.scale.maxMapHeightCells,
    )
  )
    return {
      valid: false,
      issue: {
        code: "COMPOSITION_OCCUPIED_CELL_LIMIT",
        message: "必要次数を満たすPieceの最小占有セル数が上限を超えています。",
        context: { required: area },
      },
    };
  if (entities > s.limits.maxTotalEntities)
    return {
      valid: false,
      issue: {
        code: "COMPOSITION_REQUIRED_ENTITY_LIMIT",
        message: "必須ContentのEntityグループ数が上限を超えています。",
        context: { required: entities },
      },
    };
  return {
    valid: true,
    evaluation: {
      pieces,
      capabilities,
      minimumDegrees,
      topology: {
        status: "necessary-conditions-satisfied",
        minimumRequiredEdges,
        minimumRequiredEndpoints,
        minimumNormalEndpoints,
        requiredAdjacencyEdgeLowerBound: adjacencyEdges,
        availableEndpointUpperBound,
        availableNormalEndpointUpperBound,
        potentialEdgeCount,
        additionalConnectionUpperBoundNecessary,
        roomDegrees: capabilities.map((c, i) => ({
          roomKey: roomKey(i),
          minimumDegree: minimumDegrees[i],
          maxDegree: c.maxDegree,
          maxNormalDegree: c.maxNormalDegree,
        })),
        physicalPlacement: "not-evaluated",
        graphRealization: "not-evaluated",
      },
    },
  };
}
