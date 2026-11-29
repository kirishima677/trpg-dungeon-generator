import type { RandomSource } from "../../random";
import { randomInt } from "../../random";
import { directionVector, oppositeDirection } from "../../../utils/geometry";
import type { PlacementRoomModel, PreparedPlacementVariant } from "./model";
import type { PlacementState } from "./state";
import type { GridPoint } from "./types";
import { PLACEMENT_LIMITS } from "./types";
import { compareIds } from "../canonical";
export function placementRoomOrder(
  state: PlacementState,
): PlacementRoomModel[] {
  const placed = state.placements;
  const rows = state.model.rooms
    .map((room) => {
      state.run.tick(1 + room.vertex.normalNeighborRoomKeys.length);
      return {
        room,
        normalPlaced: room.vertex.normalNeighborRoomKeys.filter((k) =>
          placed.has(k),
        ).length,
      };
    })
    .filter(
      (r) =>
        !placed.has(r.room.vertex.roomKey) &&
        (!placed.size || r.normalPlaced > 0),
    );
  return rows
    .sort(
      (a, b) =>
        a.room.pieces.length - b.room.pieces.length ||
        b.normalPlaced - a.normalPlaced ||
        b.room.vertex.normalDegree - a.room.vertex.normalDegree ||
        b.room.minimumCells - a.room.minimumCells ||
        compareIds(a.room.vertex.roomKey, b.room.vertex.roomKey),
    )
    .map((r) => r.room);
}
export interface PlacementCoordinate extends GridPoint {
  score: number;
}
/** Bounded heuristic proposals. Only tiny maps enumerate every possible origin. */
export function placementCoordinateCandidates(
  state: PlacementState,
  room: PlacementRoomModel,
  variant: PreparedPlacementVariant,
  rng: RandomSource,
): PlacementCoordinate[] {
  const { model, run } = state,
    { width, height } = model.bounds,
    maxX = width - variant.w,
    maxY = height - variant.h;
  if (maxX < 0 || maxY < 0) return [];
  const seen = new Set<string>(),
    points: GridPoint[] = [];
  const add = (x: number, y: number) => {
    run.tick();
    if (
      !Number.isSafeInteger(x) ||
      !Number.isSafeInteger(y) ||
      x < 0 ||
      y < 0 ||
      x > maxX ||
      y > maxY ||
      points.length >= PLACEMENT_LIMITS.coordinatesPerVariant
    )
      return;
    const key = `${x},${y}`;
    if (!seen.has(key)) {
      seen.add(key);
      points.push({ x, y });
    }
  };
  const neighbors = room.vertex.normalNeighborRoomKeys
      .map((k) => state.placements.get(k))
      .filter((r) => r !== undefined),
    c = model.context.settings.placement.roomClearanceCells;
  // Reserve global proposals before anchor proposals can fill the cap.
  for (const fx of [0.5, 0.25, 0.75, 0, 1])
    for (const fy of [0.5, 0.25, 0.75, 0, 1])
      add(Math.floor(maxX * fx), Math.floor(maxY * fy));
  if (width * height <= 64) {
    for (let y = 0; y <= maxY; y++) for (let x = 0; x <= maxX; x++) add(x, y);
  } else
    for (let i = 0; i < PLACEMENT_LIMITS.randomCoordinates; i++)
      add(
        maxX ? randomInt(rng, 0, maxX) : 0,
        maxY ? randomInt(rng, 0, maxY) : 0,
      );
  const anchorRooms = neighbors.slice(0, PLACEMENT_LIMITS.anchorRooms),
    lists = anchorRooms.map((anchor) => {
      const pairs: {
        a: (typeof anchor.connectors)[number];
        b: (typeof variant.connectors)[number];
      }[] = [];
      // Keep at most 16 pairs; never materialize the full port cross-product.
      for (const facing of [true, false]) {
        outer: for (const a of anchor.connectors)
          for (const b of variant.connectors) {
            if (pairs.length === PLACEMENT_LIMITS.anchorPairs) break outer;
            run.tick();
            if ((b.direction === oppositeDirection(a.direction)) === facing)
              pairs.push({ a, b });
          }
      }
      return { anchor, pairs };
    });
  // Round-robin anchors prevent a high-degree room's first neighbor monopolizing proposals.
  for (let p = 0; p < PLACEMENT_LIMITS.anchorPairs; p++)
    for (const { pairs } of lists) {
      const pair = pairs[p];
      if (!pair) continue;
      const v = directionVector(pair.a.direction);
      for (const gap of [c + 1, c + 3, c + 7, c + 15])
        add(
          pair.a.cell.x + v.x * gap - pair.b.cell.x,
          pair.a.cell.y + v.y * gap - pair.b.cell.y,
        );
    }
  for (const anchor of anchorRooms)
    for (const gap of [c, c + 2, c + 6, c + 14]) {
      add(anchor.bounds.x + anchor.bounds.w + gap, anchor.y);
      add(anchor.x - variant.w - gap, anchor.y);
      add(anchor.x, anchor.bounds.y + anchor.bounds.h + gap);
      add(anchor.x, anchor.y - variant.h - gap);
    }
  return points
    .map((p) => {
      run.tick();
      run.metrics.coordinateEvaluations++;
      return { ...p, score: scorePlacementCoordinate(state, room, variant, p) };
    })
    .sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);
}
export function scorePlacementCoordinate(
  state: PlacementState,
  room: PlacementRoomModel,
  v: PreparedPlacementVariant,
  p: GridPoint,
): number {
  const { model, run } = state,
    preference = model.context.settings.placement.placementPreference,
    c = model.context.settings.placement.roomClearanceCells,
    desired =
      c + (preference === "compact" ? 1 : preference === "balanced" ? 4 : 12),
    cx = 2 * p.x + v.w,
    cy = 2 * p.y + v.h;
  const old = state.occupiedBounds,
    left = state.placements.size ? Math.min(old.x, p.x) : p.x,
    top = state.placements.size ? Math.min(old.y, p.y) : p.y;
  const b = {
    w: Math.max(state.placements.size ? old.x + old.w : 0, p.x + v.w) - left,
    h: Math.max(state.placements.size ? old.y + old.h : 0, p.y + v.h) - top,
  };
  let distancePenalty = 0,
    orientationPenalty = 0,
    shortDistance = 0;
  for (const key of room.vertex.neighborRoomKeys) {
    run.tick();
    const n = state.placements.get(key);
    if (!n) continue;
    const d =
        Math.abs(cx - (2 * n.x + n.bounds.w)) +
        Math.abs(cy - (2 * n.y + n.bounds.h)),
      target = 2 * desired + Math.min(v.w + n.bounds.w, v.h + n.bounds.h);
    distancePenalty += Math.abs(d - target);
    shortDistance += d;
    // Opposing directions are a preference; turns remain valid for manual Routing.
    run.tick(v.connectors.length + n.connectors.length);
    const directions = new Set(n.connectors.map((c) => c.direction));
    if (
      !v.connectors.some((c) => directions.has(oppositeDirection(c.direction)))
    )
      orientationPenalty += 8;
  }
  let score =
    8 * distancePenalty +
    (preference === "compact" ? 4 : preference === "balanced" ? 1 : 0) *
      b.w *
      b.h +
    orientationPenalty;
  if (
    !state.placements.size ||
    model.context.settings.topology.style === "hub-and-spoke"
  )
    score +=
      (Math.abs(cx - model.bounds.width) + Math.abs(cy - model.bounds.height)) *
      Math.max(1, room.vertex.normalDegree);
  if (model.context.settings.topology.style === "linear")
    for (const key of room.vertex.normalNeighborRoomKeys) {
      run.tick();
      const n = state.placements.get(key);
      if (n) score += 2 * Math.abs(cy - (2 * n.y + n.bounds.h));
    }
  if (model.context.settings.topology.style === "loop-rich")
    score += shortDistance;
  if (model.context.settings.topology.style === "branching")
    score -= Math.min(b.w, b.h);
  if (model.context.settings.routing.preferShortRoutes) score += shortDistance;
  return score;
}
