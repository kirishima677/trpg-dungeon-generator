import type { CorridorCell } from "../../../editor/connectors/corridor/corridorGeometry";
import {
  NORTH,
  EAST,
  SOUTH,
  WEST,
} from "../../../editor/connectors/corridor/directions";
import type {
  GridPoint,
  GeneratedConnectionType,
  CorridorLayer,
  RoutingIssue,
  RoutingTick,
} from "./types";
import { ROUTING_LIMITS } from "./types";
import { routingIssue, RoutingStop } from "./runtime";
interface OwnedCell {
  position: GridPoint;
  type: GeneratedConnectionType;
  owners: Map<string, number>;
}
export interface CorridorOccupancyCell extends GridPoint {
  type: GeneratedConnectionType;
  layer: CorridorLayer;
  ownerEdgeKeys: string[];
  connectionMask: number;
  directionReferences: number[];
}
export class CorridorOccupancyGrid {
  private readonly cells = new Map<string, OwnedCell>();
  private readonly paths = new Map<
    string,
    { keys: string[]; type: GeneratedConnectionType }
  >();
  private references = 0;
  private revisionValue = 0;
  readonly allowMerging: boolean;
  readonly limit: number;
  constructor(
    allowMerging: boolean,
    limit: number = ROUTING_LIMITS.networkCells,
  ) {
    if (
      typeof allowMerging !== "boolean" ||
      !Number.isSafeInteger(limit) ||
      limit < 0 ||
      limit > ROUTING_LIMITS.networkCells
    )
      throw Error("通路占有設定が不正です。");
    this.allowMerging = allowMerging;
    this.limit = limit;
  }
  get size() {
    return this.cells.size;
  }
  get revision() {
    return this.revisionValue;
  }
  get pathCellReferences() {
    return this.references;
  }
  private key(p: GridPoint) {
    return `${p.x},${p.y}`;
  }
  canUse(p: GridPoint, type: GeneratedConnectionType) {
    const old = this.cells.get(this.key(p));
    return (
      !old ||
      (this.allowMerging && type === "corridor" && old.type === "corridor")
    );
  }
  ownersAt(p: GridPoint) {
    return [...(this.cells.get(this.key(p))?.owners.keys() ?? [])].sort();
  }
  register(
    edgeKey: string,
    type: GeneratedConnectionType,
    cells: readonly CorridorCell[],
    tick: RoutingTick = () => {},
  ): RoutingIssue | undefined {
    if (
      this.paths.has(edgeKey) ||
      !edgeKey ||
      !["corridor", "door", "secret"].includes(type)
    )
      return routingIssue(
        "ROUTING_PLAN_INVALID",
        "経路所有者が重複または不正です。",
      );
    if (this.references + cells.length > ROUTING_LIMITS.pathCellReferences)
      throw new RoutingStop(
        "budget-exceeded",
        routingIssue(
          "ROUTING_PATH_REFERENCE_LIMIT",
          "経路セル参照数の上限に達しました。",
        ),
      );
    const keys: string[] = [],
      seen = new Set<string>();
    let added = 0;
    for (const p of cells) {
      tick();
      const key = this.key(p);
      if (
        !Number.isSafeInteger(p.x) ||
        !Number.isSafeInteger(p.y) ||
        !Number.isInteger(p.connections) ||
        p.connections < 0 ||
        p.connections > 15 ||
        seen.has(key)
      )
        return routingIssue(
          "ROUTING_DIRECTION_MASK_INVALID",
          "通路セル・マスクが不正または重複しています。",
        );
      seen.add(key);
      keys.push(key);
      if (!this.canUse(p, type))
        return routingIssue(
          type === "secret" || this.cells.get(key)?.type === "secret"
            ? "ROUTING_SECRET_LAYER_CONFLICT"
            : "ROUTING_CORRIDOR_MERGE_FORBIDDEN",
          "互換性のない通路セル共有です。",
          { edgeKey, x: p.x, y: p.y },
        );
      if (!this.cells.has(key)) added++;
    }
    if (this.size + added > this.limit)
      return routingIssue(
        "ROUTING_TOTAL_CORRIDOR_CELL_LIMIT",
        "通路セル和集合の上限を超えています。",
        { edgeKey, total: this.size + added, limit: this.limit },
      );
    tick(cells.length);
    for (let i = 0; i < cells.length; i++) {
      const p = cells[i],
        key = keys[i];
      let c = this.cells.get(key);
      if (!c) {
        c = { position: { x: p.x, y: p.y }, type, owners: new Map() };
        this.cells.set(key, c);
      }
      c.owners.set(edgeKey, p.connections);
    }
    this.paths.set(edgeKey, { keys, type });
    this.references += cells.length;
    this.revisionValue++;
  }
  release(edgeKey: string, tick: RoutingTick = () => {}) {
    const path = this.paths.get(edgeKey);
    if (!path) throw Error("未登録の経路を解除できません。");
    tick(path.keys.length);
    for (const key of path.keys)
      if (!this.cells.get(key)?.owners.has(edgeKey))
        throw Error("通路所有者が不整合です。");
    for (const key of path.keys) {
      const cell = this.cells.get(key)!;
      cell.owners.delete(edgeKey);
      if (!cell.owners.size) this.cells.delete(key);
    }
    this.paths.delete(edgeKey);
    this.references -= path.keys.length;
    this.revisionValue++;
  }
  snapshot(tick: RoutingTick = () => {}): CorridorOccupancyCell[] {
    const result: CorridorOccupancyCell[] = [];
    for (const c of this.cells.values()) {
      let connectionMask = 0;
      const directionReferences = [0, 0, 0, 0];
      for (const mask of c.owners.values()) {
        tick();
        connectionMask |= mask;
        for (const [i, bit] of [NORTH, EAST, SOUTH, WEST].entries())
          if (mask & bit) directionReferences[i]++;
      }
      result.push({
        ...c.position,
        type: c.type,
        layer: c.type === "secret" ? "secret" : "normal",
        ownerEdgeKeys: [...c.owners.keys()].sort(),
        connectionMask,
        directionReferences,
      });
    }
    return result.sort((a, b) => a.y - b.y || a.x - b.x);
  }
}
