import { test } from "node:test";
import assert from "node:assert/strict";
import type { Piece, Rotation } from "../src/model/types";
import { compositionPiece } from "./fixtures/compositionFixture";
import {
  preparePlacementVariant,
  placePreparedVariant,
  PlacementOccupancyGrid,
} from "../src/model/generation/placement";
import {
  getWorldCells,
  getWorldConnectors,
  roomBounds,
} from "../src/utils/geometry";
import {
  connectorPoint,
  connectorOutsideCell,
} from "../src/editor/connectors/connectionGeometry";
import { detectCollision } from "../src/editor/collision/collisionDetection";

test("known rotation coordinates match the editor cell origin, connector boundary and outside cell", () => {
  const piece = compositionPiece("two", 2, 1, 1),
    before = JSON.stringify(piece);
  const expected = [
    {
      cell: { x: 0, y: 0 },
      direction: "north",
      boundary: { x: 0.5, y: 0 },
      outside: { x: 0, y: -1 },
    },
    {
      cell: { x: 0, y: 0 },
      direction: "east",
      boundary: { x: 1, y: 0.5 },
      outside: { x: 1, y: 0 },
    },
    {
      cell: { x: 1, y: 0 },
      direction: "south",
      boundary: { x: 1.5, y: 1 },
      outside: { x: 1, y: 1 },
    },
    {
      cell: { x: 0, y: 1 },
      direction: "west",
      boundary: { x: 0, y: 1.5 },
      outside: { x: -1, y: 1 },
    },
  ];
  for (const [i, rotation] of ([0, 90, 180, 270] as Rotation[]).entries()) {
    const variant = preparePlacementVariant(piece, rotation, ["corridor"]);
    const c = variant.connectors[0];
    assert.deepEqual(
      {
        cell: c.cell,
        direction: c.direction,
        boundary: c.boundary,
        outside: c.outside,
      },
      expected[i],
    );
    assert.deepEqual(
      { w: variant.w, h: variant.h },
      i % 2 ? { w: 1, h: 2 } : { w: 2, h: 1 },
    );
    const room = placePreparedVariant(variant, "room", null, 4, 7),
      editor = {
        id: "room",
        pieceId: piece.id,
        piece,
        rotation,
        position: { x: 4, y: 7 },
      };
    assert.deepEqual(
      room.cells,
      getWorldCells(editor).sort((a, b) => a.y - b.y || a.x - b.x),
    );
    assert.deepEqual(room.bounds, roomBounds(editor));
    const ec = getWorldConnectors(editor)[0];
    assert.deepEqual(room.connectors[0].cell, ec.worldPosition);
    assert.equal(room.connectors[0].direction, ec.worldDirection);
    assert.deepEqual(room.connectors[0].boundary, connectorPoint(ec));
    assert.deepEqual(
      room.connectors[0].outside,
      connectorOutsideCell({
        position: connectorPoint(ec),
        direction: ec.worldDirection,
      }),
    );
  }
  assert.equal(JSON.stringify(piece), before);
});
test("nonrectangular and concave pieces retain empty cells, bounds, area and all rotations", () => {
  const l: Piece = {
    ...compositionPiece("l", 3, 3, 0),
    cells: [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: 2 },
    ],
  };
  const concave: Piece = {
    ...compositionPiece("u", 3, 3, 0),
    cells: Array.from({ length: 9 }, (_, i) => ({
      x: i % 3,
      y: Math.floor(i / 3),
    })).filter((p) => p.x !== 1 || p.y === 2),
  };
  for (const piece of [l, concave])
    for (const rotation of [0, 90, 180, 270] as const) {
      const v = preparePlacementVariant(piece, rotation, []);
      assert.equal(v.cells.length, piece.cells.length);
      assert.equal(
        new Set(v.cells.map((p) => `${p.x},${p.y}`)).size,
        piece.cells.length,
      );
      assert.equal(v.w, 3);
      assert.equal(v.h, 3);
    }
  const grid = new PlacementOccupancyGrid({ width: 4, height: 4 });
  grid.occupy("L", l.cells);
  assert.equal(grid.canPlace([{ x: 1, y: 1 }]), true);
  grid.occupy("hole", [{ x: 1, y: 1 }]);
  assert.equal(grid.size, 6);
  const a = {
      id: "a",
      pieceId: l.id,
      piece: l,
      rotation: 0 as const,
      position: { x: 0, y: 0 },
    },
    b = {
      id: "b",
      pieceId: "one",
      piece: compositionPiece("one", 1, 1, 0),
      rotation: 0 as const,
      position: { x: 1, y: 1 },
    };
  assert.equal(detectCollision(b, [a]), false);
});
test("occupancy operations are atomic, ownership is bounded and out-of-bounds is unavailable", () => {
  const grid = new PlacementOccupancyGrid({ width: 512, height: 512 });
  assert.equal(grid.isOccupied({ x: -1, y: 0 }), true);
  assert.equal(grid.getOwner({ x: 512, y: 0 }), undefined);
  assert.equal(grid.canPlace([{ x: 512, y: 0 }]), false);
  assert.equal(grid.canPlace([]), false);
  grid.occupy("corner", [{ x: 511, y: 511 }]);
  assert.equal(grid.getOwner({ x: 511, y: 511 }), "corner");
  assert.equal(grid.size, 1);
  for (const cells of [
    [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
    ],
    [
      { x: 0, y: 0 },
      { x: 511, y: 511 },
    ],
    [{ x: 0.5, y: 0 }],
    [{ x: 0, y: -1 }],
  ]) {
    assert.throws(() => grid.occupy("bad", cells));
    assert.equal(grid.size, 1);
    assert.equal(grid.getOwner({ x: 0, y: 0 }), undefined);
  }
  assert.throws(() => grid.occupy("corner", [{ x: 1, y: 1 }]));
  assert.throws(() => grid.release("bad"));
  grid.release("corner");
  for (let i = 0; i < 200; i++) grid.occupy(`r${i}`, [{ x: i, y: 0 }]);
  assert.throws(() => grid.occupy("overflow", [{ x: 300, y: 0 }]));
  for (let i = 0; i < 200; i++) grid.release(`r${i}`);
  for (let i = 0; i < 1000; i++) {
    grid.occupy("reuse", [{ x: 0, y: 0 }]);
    grid.release("reuse");
  }
  assert.equal(grid.size, 0);
  assert.equal(grid.roomCount, 0);
  assert.throws(() => new PlacementOccupancyGrid({ width: 513, height: 1 }));
});
test("Manhattan clearance masks share reference counts and release without removing another halo", () => {
  const grid = new PlacementOccupancyGrid({ width: 8, height: 8 }, 1);
  grid.occupy("a", [{ x: 2, y: 2 }]);
  assert.equal(grid.canPlace([{ x: 3, y: 2 }]), false);
  assert.equal(grid.canPlace([{ x: 3, y: 3 }]), true);
  grid.occupy("b", [{ x: 4, y: 2 }]);
  assert.equal(grid.clearanceCount({ x: 3, y: 2 }), 2);
  grid.release("a");
  assert.equal(grid.clearanceCount({ x: 3, y: 2 }), 1);
  assert.equal(grid.canPlace([{ x: 3, y: 2 }]), false);
  grid.release("b");
  assert.equal(grid.clearanceCount({ x: 3, y: 2 }), 0);
  grid.occupy("edge", [{ x: 0, y: 0 }]);
  assert.equal(grid.size, 1);
  grid.release("edge");
  const c2 = new PlacementOccupancyGrid({ width: 8, height: 8 }, 2);
  c2.occupy("a", [{ x: 2, y: 2 }]);
  assert.equal(c2.canPlace([{ x: 3, y: 3 }]), false);
  assert.equal(c2.canPlace([{ x: 4, y: 3 }]), true);
});
test("fixed random shapes and candidates match an independent Manhattan reference and restore occupancy", () => {
  let state = 123456;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state >>> 8;
  };
  for (let c = 0; c <= 2; c++)
    for (let trial = 0; trial < 60; trial++) {
      const grid = new PlacementOccupancyGrid({ width: 8, height: 8 }, c),
        placed: { x: number; y: number }[][] = [];
      let count = 0;
      for (let n = 0; n < 8; n++) {
        const x = next() % 8,
          y = next() % 8,
          cells = [{ x, y }, ...(next() % 2 && x < 7 ? [{ x: x + 1, y }] : [])];
        const expected = placed.every((room) =>
          room.every((a) =>
            cells.every((b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > c),
          ),
        );
        assert.equal(grid.canPlace(cells), expected);
        if (expected) {
          grid.occupy(String(count++), cells);
          placed.push(cells);
        }
      }
      for (let i = count - 1; i >= 0; i--) grid.release(String(i));
      assert.equal(grid.size, 0);
      for (let y = 0; y < 8; y++)
        for (let x = 0; x < 8; x++) {
          assert.equal(grid.isOccupied({ x, y }), false);
          assert.equal(grid.clearanceCount({ x, y }), 0);
        }
    }
});

test("interrupted occupancy deltas are atomic and four successive quarter-turns preserve random connected shapes", () => {
  const grid = new PlacementOccupancyGrid({ width: 8, height: 8 }, 2);
  let ticks = 0;
  assert.throws(() =>
    grid.occupy("interrupted", [{ x: 3, y: 3 }], () => {
      if (++ticks > 5) throw Error("stop");
    }),
  );
  assert.equal(grid.size, 0);
  assert.equal(grid.roomCount, 0);
  assert.equal(grid.clearanceCount({ x: 3, y: 3 }), 0);
  grid.occupy("a", [{ x: 3, y: 3 }]);
  assert.throws(() =>
    grid.release("a", () => {
      throw Error("stop");
    }),
  );
  assert.equal(grid.getOwner({ x: 3, y: 3 }), "a");
  grid.release("a");
  let seed = 17;
  const next = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return seed;
  };
  for (let trial = 0; trial < 40; trial++) {
    const cells = new Map<string, { x: number; y: number }>();
    let x = 0,
      y = 0;
    cells.set("0,0", { x, y });
    for (let i = 0; i < 12; i++) {
      const d = (next() >>> 16) % 4;
      x += d === 1 ? 1 : d === 3 ? -1 : 0;
      y += d === 2 ? 1 : d === 0 ? -1 : 0;
      cells.set(`${x},${y}`, { x, y });
    }
    const piece = {
      ...compositionPiece("walk", 1, 1, 0),
      cells: [...cells.values()],
    };
    const start = preparePlacementVariant(piece, 0, []).cells;
    let rotated = piece;
    for (let turn = 0; turn < 4; turn++)
      rotated = {
        ...rotated,
        cells: preparePlacementVariant(rotated, 90, []).cells,
      };
    assert.deepEqual(preparePlacementVariant(rotated, 0, []).cells, start);
    assert.equal(start.length, cells.size);
  }
});
