import type { GridPoint, PlacementTick, MapBounds } from "./types";
const noop: PlacementTick = () => {};
/** Bounded owner grid plus per-room Manhattan halos. Halos never block corridors. */
export class PlacementOccupancyGrid {
  readonly width: number;
  readonly height: number;
  readonly clearance: number;
  private readonly owners: Uint16Array;
  private readonly blocked: Uint16Array;
  private readonly rooms = new Map<
    string,
    { id: number; cells: number[]; halo: number[] }
  >();
  private readonly keys = new Map<number, string>();
  private readonly freeIds = Array.from({ length: 200 }, (_, i) => 200 - i);
  private revisionValue = 0;
  private count = 0;
  constructor(bounds: MapBounds, clearance = 0) {
    const { width, height } = bounds;
    if (
      ![width, height].every(
        (n) => Number.isSafeInteger(n) && n >= 1 && n <= 512,
      ) ||
      !Number.isSafeInteger(clearance) ||
      clearance < 0 ||
      clearance > 512
    )
      throw Error("占有グリッドの範囲が不正です。");
    this.width = width;
    this.height = height;
    this.clearance = clearance;
    this.owners = new Uint16Array(width * height);
    this.blocked = new Uint16Array(width * height);
  }
  get revision() {
    return this.revisionValue;
  }
  get size() {
    return this.count;
  }
  get roomCount() {
    return this.rooms.size;
  }
  inBounds(p: GridPoint) {
    return (
      Number.isSafeInteger(p.x) &&
      Number.isSafeInteger(p.y) &&
      p.x >= 0 &&
      p.y >= 0 &&
      p.x < this.width &&
      p.y < this.height
    );
  }
  isOccupied(p: GridPoint) {
    return !this.inBounds(p) || this.owners[p.y * this.width + p.x] !== 0;
  }
  getOwner(p: GridPoint) {
    return this.inBounds(p)
      ? this.keys.get(this.owners[p.y * this.width + p.x])
      : undefined;
  }
  clearanceCount(p: GridPoint) {
    return this.inBounds(p) ? this.blocked[p.y * this.width + p.x] : undefined;
  }
  canPlace(cells: readonly GridPoint[], tick: PlacementTick = noop) {
    const seen = new Set<number>();
    if (!cells.length) return false;
    for (const p of cells) {
      tick();
      if (!this.inBounds(p)) return false;
      const i = p.y * this.width + p.x;
      if (seen.has(i) || this.owners[i] || this.blocked[i]) return false;
      seen.add(i);
    }
    return true;
  }
  occupy(
    roomKey: string,
    cells: readonly GridPoint[],
    tick: PlacementTick = noop,
  ) {
    if (
      !roomKey ||
      this.rooms.has(roomKey) ||
      this.rooms.size >= 200 ||
      !this.canPlace(cells, tick)
    )
      throw Error("占有セル・間隔・部屋所有者が不正です。");
    // Compute the entire delta before mutating either array (including cancellation).
    const indices = cells.map((p) => p.y * this.width + p.x),
      halo = [...indices],
      seen = new Set(indices),
      distances = indices.map(() => 0);
    for (let q = 0; q < halo.length; q++) {
      tick();
      if (distances[q] >= this.clearance) continue;
      const i = halo[q],
        x = i % this.width,
        y = Math.floor(i / this.width);
      for (const [nx, ny] of [
        [x, y - 1],
        [x + 1, y],
        [x, y + 1],
        [x - 1, y],
      ]) {
        tick();
        if (nx < 0 || ny < 0 || nx >= this.width || ny >= this.height) continue;
        const ni = ny * this.width + nx;
        if (!seen.has(ni)) {
          seen.add(ni);
          halo.push(ni);
          distances.push(distances[q] + 1);
        }
      }
    }
    tick(indices.length + halo.length);
    const id = this.freeIds[this.freeIds.length - 1];
    for (const i of halo)
      if (this.blocked[i] >= 200) throw Error("間隔参照数が不正です。");
    this.freeIds.pop();
    for (const i of indices) this.owners[i] = id;
    for (const i of halo) this.blocked[i]++;
    this.rooms.set(roomKey, { id, cells: indices, halo });
    this.keys.set(id, roomKey);
    this.count += indices.length;
    this.revisionValue++;
  }
  release(roomKey: string, tick: PlacementTick = noop) {
    const r = this.rooms.get(roomKey);
    if (!r) throw Error("未配置の部屋は解除できません。");
    tick(r.cells.length + r.halo.length);
    for (const i of r.cells)
      if (this.owners[i] !== r.id) throw Error("占有所有者が不正です。");
    for (const i of r.halo)
      if (!this.blocked[i]) throw Error("間隔参照数が不正です。");
    for (const i of r.cells) this.owners[i] = 0;
    for (const i of r.halo) this.blocked[i]--;
    this.rooms.delete(roomKey);
    this.keys.delete(r.id);
    this.freeIds.push(r.id);
    this.count -= r.cells.length;
    this.revisionValue++;
  }
}
