import type {
  GeneratedRoomPlacement,
  GridBounds,
  PlacementIssue,
} from "./types";
import { PlacementOccupancyGrid } from "./occupancy";
import {
  FreeSpaceConnectivity,
  evaluatePhysicalConnectors,
  isPhysicalEvaluation,
} from "./connectors";
import type { PhysicalEvaluation } from "./connectors";
import type { PlacementModel, PreparedPlacementVariant } from "./model";
import { placePreparedVariant } from "./model";
import { PlacementRun, placementIssue } from "./runtime";
export function occupiedPlacementBounds(
  rooms: Iterable<GeneratedRoomPlacement>,
): GridBounds {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const r of rooms) {
    minX = Math.min(minX, r.bounds.x);
    minY = Math.min(minY, r.bounds.y);
    maxX = Math.max(maxX, r.bounds.x + r.bounds.w);
    maxY = Math.max(maxY, r.bounds.y + r.bounds.h);
  }
  return minX === Infinity
    ? { x: 0, y: 0, w: 0, h: 0 }
    : { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}
export class PlacementState {
  readonly model: PlacementModel;
  readonly run: PlacementRun;
  readonly placements = new Map<string, GeneratedRoomPlacement>();
  readonly grid: PlacementOccupancyGrid;
  readonly freeSpace: FreeSpaceConnectivity;
  occupiedBounds: GridBounds = { x: 0, y: 0, w: 0, h: 0 };
  constructor(model: PlacementModel, run: PlacementRun) {
    this.model = model;
    this.run = run;
    run.tick(1 + Math.ceil((model.bounds.width * model.bounds.height) / 1024));
    this.grid = new PlacementOccupancyGrid(
      model.bounds,
      model.context.settings.placement.roomClearanceCells,
    );
    this.freeSpace = new FreeSpaceConnectivity(this.grid);
  }
  get occupiedCellCount() {
    return this.grid.size;
  }
  tryPlace(
    roomKey: string,
    variant: PreparedPlacementVariant,
    x: number,
    y: number,
  ): PlacementIssue | undefined {
    const { model, run } = this;
    run.tick();
    if (this.placements.has(roomKey) || !model.byRoom.has(roomKey))
      return placementIssue(
        "PLACEMENT_PLAN_INVALID",
        "部屋の重複または未知のRoom Keyです。",
      );
    if (
      !Number.isSafeInteger(x) ||
      !Number.isSafeInteger(y) ||
      x < 0 ||
      y < 0 ||
      x + variant.w > model.bounds.width ||
      y + variant.h > model.bounds.height
    )
      return placementIssue(
        "PLACEMENT_MAP_BOUNDS_EXCEEDED",
        "配置の外接範囲がマップ領域外です。",
        { roomKey, x, y },
      );
    let minimum = this.grid.size + variant.cells.length;
    for (const r of model.rooms) {
      run.tick();
      if (
        r.vertex.roomKey !== roomKey &&
        !this.placements.has(r.vertex.roomKey)
      )
        minimum += r.minimumCells;
    }
    if (
      minimum >
      (model.context.settings.scale.maxTotalOccupiedRoomCells ?? Infinity)
    )
      return placementIssue(
        "PLACEMENT_OCCUPIED_CELL_LIMIT",
        "実セル数と未配置部屋の最小実セル数が上限を超えています。",
        { roomKey },
      );
    const room = placePreparedVariant(
      variant,
      roomKey,
      model.byRoom.get(roomKey)!.vertex.roomThemeId,
      x,
      y,
    );
    run.tick(room.cells.length + room.connectors.length);
    for (const p of room.cells) {
      run.tick();
      run.metrics.collisionChecks++;
      if (this.grid.isOccupied(p))
        return placementIssue(
          "PLACEMENT_ROOM_COLLISION",
          "占有セルが重なっています。",
          {
            roomKey,
            otherRoomKey: this.grid.getOwner(p) ?? "out-of-bounds",
            x: p.x,
            y: p.y,
          },
        );
      run.metrics.clearanceChecks++;
      if (this.grid.clearanceCount(p))
        return placementIssue(
          "PLACEMENT_ROOM_CLEARANCE_VIOLATION",
          "部屋間のマンハッタン間隔を満たしません。",
          { roomKey, clearance: this.grid.clearance },
        );
    }
    this.grid.occupy(roomKey, room.cells, run.tick);
    this.placements.set(roomKey, room);
    const physical = evaluatePhysicalConnectors(
      model,
      this.placements,
      this.grid,
      run,
    );
    if (!isPhysicalEvaluation(physical)) {
      this.undo(roomKey);
      return physical;
    }
    this.occupiedBounds = occupiedPlacementBounds(this.placements.values());
    run.tick(this.placements.size);
    return undefined;
  }
  undo(roomKey: string) {
    this.grid.release(roomKey, this.run.tick);
    this.placements.delete(roomKey);
    this.run.tick(this.placements.size + 1);
    this.occupiedBounds = occupiedPlacementBounds(this.placements.values());
  }
  complete(): PhysicalEvaluation | PlacementIssue {
    return evaluatePhysicalConnectors(
      this.model,
      this.placements,
      this.grid,
      this.run,
      this.freeSpace,
    );
  }
}
