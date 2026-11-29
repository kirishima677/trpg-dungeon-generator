import type { GenerationContext } from "../context";
import type { AdjacencyRule } from "../profile";
import { getWorldConnectors, pieceBounds } from "../../../utils/geometry";
import { deepFreeze } from "../canonical";
import type { ConnectionType } from "../../types";
import type {
  PlannedPieceCandidate,
  PlannedRequiredContent,
  PlannedRoomCapabilities,
} from "./types";
import { CompositionRun } from "./runtime";
import { normalizeEntityContentSnapshot } from "../../entity";

export interface CompositionCandidate {
  index: number;
  roomThemeId: string | null;
  minCount: number;
  maxCount: number;
  weight: number;
  requiredRuleId?: string;
  pieceCandidates: PlannedPieceCandidate[];
  multipleRoomPieces: PlannedPieceCandidate[];
  multipleCapabilities?: PlannedRoomCapabilities;
  requiredContents: PlannedRequiredContent[];
  capabilities: PlannedRoomCapabilities;
  requiredTargets: Set<string>;
}
export interface CompositionModel {
  candidates: CompositionCandidate[];
  byTheme: Map<string, CompositionCandidate>;
  rules: AdjacencyRule[];
  requiredRules: AdjacencyRule[];
  forbiddenPairs: Set<string>;
  roomCount: number;
  minimumArea: number;
  minimumEntities: number;
  maximumDegree: number;
  reachable: Set<number>;
  capacity: number;
}
export const themePairKey = (a: string | null, b: string | null) =>
  JSON.stringify(
    [a, b].sort((x, y) =>
      x === y ? 0 : x === null ? -1 : y === null ? 1 : x < y ? -1 : 1,
    ),
  );
export function summarizeCapabilities(
  pieces: readonly PlannedPieceCandidate[],
  maxDegree: number,
): PlannedRoomCapabilities {
  const variants = pieces.flatMap((p) => p.variants);
  return {
    minOccupiedCells: Math.min(...pieces.map((p) => p.occupiedCellCount)),
    maxOccupiedCells: Math.max(...pieces.map((p) => p.occupiedCellCount)),
    minConnectorCapacity: Math.min(...variants.map((v) => v.connectorCapacity)),
    maxConnectorCapacity: Math.max(...variants.map((v) => v.connectorCapacity)),
    maxDegree: Math.min(
      maxDegree,
      Math.max(...variants.map((v) => v.connectorCapacity)),
    ),
    maxNormalDegree: Math.min(
      maxDegree,
      Math.max(...variants.map((v) => v.normalConnectorCapacity)),
    ),
    supportedRotations: [...new Set(variants.map((v) => v.rotation))].sort(
      (a, b) => a - b,
    ),
  };
}
/** Reuses the ready Context's Resolver results. No new library reads or random draws. */
export function buildCompositionCandidates(
  context: GenerationContext,
  run: CompositionRun,
): CompositionCandidate[] {
  const s = context.settings,
    areaLimit = Math.min(
      s.scale.maxMapWidthCells * s.scale.maxMapHeightCells,
      s.scale.maxTotalOccupiedRoomCells ?? Infinity,
    );
  const rules = s.roomComposition.adjacencyRules;
  const connectionTypes = (["corridor", "door", "secret"] as const).filter(
    (t) => s.topology.connectionTypeWeights[t] > 0,
  );
  const normal = connectionTypes.some((t) => t !== "secret");
  const result: CompositionCandidate[] = [];
  const contentChecks = new Map<string, boolean>();
  const geometry = new Map<string, PlannedPieceCandidate["variants"][number]>();
  for (const source of context.preflight.candidates.rooms) {
    run.tick();
    run.metrics.candidateEvaluations++;
    const roomThemeId = source.kind === "themed" ? source.theme.id : null;
    const rule = s.roomComposition.roomThemeRules.find(
      (r) => r.roomThemeId === roomThemeId,
    );
    const requiredTargets = new Set(
      rules
        .filter(
          (r) =>
            r.relation === "required" && r.sourceRoomThemeId === roomThemeId,
        )
        .map((r) => r.targetRoomThemeId),
    );
    const pieces: PlannedPieceCandidate[] = [];
    for (const candidate of source.pieces) {
      run.tick();
      const piece = candidate.definition,
        occupiedCellCount = piece.cells.length;
      if (occupiedCellCount > areaLimit || !candidate.weight) continue;
      const variants: PlannedPieceCandidate["variants"] = [];
      for (const rotation of candidate.rotations) {
        const geometryKey = JSON.stringify([piece.id, rotation]),
          cached = geometry.get(geometryKey);
        if (cached) {
          run.tick();
          variants.push(cached);
          continue;
        }
        // Reserve every cell and connector transformation before the existing Geometry loop.
        run.tick(1 + piece.cells.length * 2 + piece.connectors.length * 2);
        run.metrics.pieceVariantEvaluations++;
        const bounds = pieceBounds(piece, rotation);
        const connectors = getWorldConnectors({
          id: "composition-evaluation",
          pieceId: piece.id,
          piece,
          position: { x: 0, y: 0 },
          rotation,
        }).map((c) => ({
          id: c.id,
          position: c.worldPosition,
          direction: c.worldDirection,
          kind: c.kind,
          connectionTypes: [...connectionTypes] as ConnectionType[],
        }));
        // Piece normalization already enforces unique exterior width-1 endpoints. Manual
        // connection semantics permit every connector kind for any logical connection type.
        const capacity = connectionTypes.length ? connectors.length : 0;
        if (
          bounds.w <= s.scale.maxMapWidthCells &&
          bounds.h <= s.scale.maxMapHeightCells
        ) {
          const variant = {
            rotation,
            boundingWidth: bounds.w,
            boundingHeight: bounds.h,
            connectorCapacity: capacity,
            normalConnectorCapacity: normal ? capacity : 0,
            connectors,
          };
          variants.push(variant);
          geometry.set(geometryKey, variant);
        }
      }
      if (variants.length)
        pieces.push({
          pieceId: piece.id,
          weight: candidate.weight,
          occupiedCellCount,
          variants,
        });
    }
    let bad = false;
    for (const r of source.requiredContents) {
      run.tick();
      if (r.status !== "resolved" || r.conflict || !r.content) {
        bad = true;
        continue;
      }
      if (!contentChecks.has(r.content.id)) {
        run.tick(1 + Math.ceil(JSON.stringify(r.content).length / 1024));
        try {
          normalizeEntityContentSnapshot(r.content);
          contentChecks.set(r.content.id, true);
        } catch {
          contentChecks.set(r.content.id, false);
        }
      }
      if (!contentChecks.get(r.content.id)) bad = true;
    }
    if (!pieces.length || bad) {
      run.report({
        code: bad
          ? "COMPOSITION_REQUIRED_CONTENT_MISSING"
          : "COMPOSITION_NO_ELIGIBLE_PIECES",
        message: "部屋候補に適格なPieceまたは必須Contentがありません。",
        context: { roomThemeId: roomThemeId ?? "(unthemed)" },
      });
      continue;
    }
    const multipleRoomPieces = pieces
      .map((p) => {
        run.tick(1 + p.variants.length);
        return {
          ...p,
          variants: p.variants.filter(
            (v) =>
              v.connectorCapacity >= Math.max(1, requiredTargets.size) &&
              v.normalConnectorCapacity > 0,
          ),
        };
      })
      .filter((p) => p.variants.length);
    result.push({
      index: result.length,
      roomThemeId,
      minCount: source.minCount,
      maxCount: source.maxCount,
      weight: source.weight,
      ...(rule ? { requiredRuleId: rule.id } : {}),
      pieceCandidates: deepFreeze(pieces),
      requiredContents: deepFreeze(
        source.requiredContents.map((r) => ({
          requiredEntryId: r.entry.id,
          contentId: r.entry.contentId,
          kind: r.entry.expectedKind,
          quantity: r.entry.quantity,
        })),
      ),
      multipleRoomPieces,
      ...(multipleRoomPieces.length
        ? {
            multipleCapabilities: summarizeCapabilities(
              multipleRoomPieces,
              s.topology.maxRoomDegree,
            ),
          }
        : {}),
      capabilities: summarizeCapabilities(pieces, s.topology.maxRoomDegree),
      requiredTargets,
    });
  }
  run.metrics.maximumCandidates = result.length;
  return result;
}
export function modelForRoomCount(
  context: GenerationContext,
  base: readonly CompositionCandidate[],
  n: number,
  run: CompositionRun,
): CompositionModel {
  const candidates: CompositionCandidate[] = [],
    byTheme = new Map<string, CompositionCandidate>();
  for (const c of base) {
    run.tick();
    run.metrics.candidateEvaluations++;
    const minimumDegree = Math.max(n > 1 ? 1 : 0, c.requiredTargets.size);
    const pieces = n === 1 ? c.pieceCandidates : c.multipleRoomPieces;
    if (!pieces.length || minimumDegree > n - 1) continue;
    const caps = n === 1 ? c.capabilities : c.multipleCapabilities!;
    const candidate = {
      ...c,
      index: candidates.length,
      pieceCandidates: pieces,
      capabilities: {
        ...caps,
        maxDegree: Math.min(caps.maxDegree, n - 1),
        maxNormalDegree: Math.min(caps.maxNormalDegree, n - 1),
      },
    };
    candidates.push(candidate);
    if (candidate.roomThemeId !== null)
      byTheme.set(candidate.roomThemeId, candidate);
  }
  const reachable = new Set(
    candidates
      .filter((c) => c.weight > 0 || c.minCount > 0)
      .map((c) => c.index),
  );
  let changed = true;
  while (changed) {
    changed = false;
    for (const c of candidates) {
      run.tick();
      if (reachable.has(c.index))
        for (const id of c.requiredTargets) {
          run.tick();
          const target = byTheme.get(id);
          if (target && !reachable.has(target.index)) {
            reachable.add(target.index);
            changed = true;
          }
        }
    }
  }
  const pool = candidates.filter((c) => reachable.has(c.index));
  return {
    candidates,
    byTheme,
    rules: context.settings.roomComposition.adjacencyRules,
    requiredRules: context.settings.roomComposition.adjacencyRules.filter(
      (r) => r.relation === "required",
    ),
    forbiddenPairs: new Set(
      context.settings.roomComposition.adjacencyRules
        .filter((r) => r.relation === "forbidden")
        .map((r) => themePairKey(r.sourceRoomThemeId, r.targetRoomThemeId)),
    ),
    roomCount: n,
    reachable,
    capacity: pool.reduce(
      (sum, c) =>
        sum +
        (c.weight ||
        (c.roomThemeId !== null &&
          context.settings.roomComposition.adjacencyRules.some(
            (r) =>
              r.relation === "required" &&
              r.targetRoomThemeId === c.roomThemeId,
          ))
          ? c.maxCount
          : c.minCount),
      0,
    ),
    minimumArea: pool.length
      ? Math.min(...pool.map((c) => c.capabilities.minOccupiedCells))
      : Infinity,
    minimumEntities: pool.length
      ? Math.min(...pool.map((c) => c.requiredContents.length))
      : Infinity,
    maximumDegree: pool.length
      ? Math.max(...pool.map((c) => c.capabilities.maxDegree))
      : 0,
  };
}
