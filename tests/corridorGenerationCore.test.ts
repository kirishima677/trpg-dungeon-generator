import { test } from "node:test";
import assert from "node:assert/strict";
import { aStarRoute } from "../src/editor/connectors/routing/aStarRouter";
import { SparseOccupancyGrid } from "../src/editor/connectors/routing/occupancyGrid";
import { CorridorOccupancyGrid } from "../src/model/generation/corridors";
import { buildCorridorNetwork } from "../src/editor/connectors/corridor/corridorNetwork";
import { corridorWalls } from "../src/editor/connectors/corridor/corridorShape";
import {
  NORTH,
  EAST,
  SOUTH,
  WEST,
} from "../src/editor/connectors/corridor/directions";

test("A* generation controls preserve defaults, shortest unit-step paths and inclusive cell-length bounds", () => {
  const grid = new SparseOccupancyGrid([
      { x: 2, y: 1 },
      { x: 2, y: 2 },
      { x: 2, y: 3 },
    ]),
    start = { x: 0, y: 2 },
    goal = { x: 4, y: 2 },
    bounds = { minX: 0, minY: 0, maxX: 4, maxY: 4 };
  const baseline = aStarRoute(start, goal, grid, { bounds });
  assert.equal(baseline.status, "success");
  if (baseline.status !== "success") throw Error();
  assert.equal(baseline.cells.length, 9);
  const events: Record<string, number> = {};
  const hooked = aStarRoute(start, goal, grid, {
    bounds,
    maxPathCells: 9,
    onWork: (event) => {
      events[event] = (events[event] ?? 0) + 1;
    },
  });
  assert.deepEqual(hooked, baseline);
  assert.ok(
    events.expand > 0 &&
      events.neighbor > 0 &&
      events.queue > 0 &&
      events.inspect > 0,
  );
  assert.equal(events.expand, hooked.exploredNodes);
  assert.notEqual(
    aStarRoute(start, goal, grid, { bounds, maxPathCells: 8 }).status,
    "success",
  );
  assert.equal(
    aStarRoute(start, start, grid, { bounds, maxPathCells: 1 }).status,
    "success",
  );
  assert.equal(
    aStarRoute(start, goal, grid, { bounds, maxExploredNodes: 1 }).status,
    "limit-exceeded",
  );
  assert.throws(
    () =>
      aStarRoute(start, goal, grid, {
        onWork: () => {
          throw Error("cancelled");
        },
      }),
    /cancelled/,
  );
  assert.equal(
    aStarRoute(start, goal, grid, { neighborOrder: [{ x: 1, y: 1 }] }).status,
    "limit-exceeded",
  );
  assert.equal(
    aStarRoute(start, goal, grid, { maxPathCells: 0 }).status,
    "limit-exceeded",
  );
});
test("all 16 direction masks retain existing renderer semantics", () => {
  for (let mask = 0; mask < 16; mask++) {
    const grid = new CorridorOccupancyGrid(true);
    assert.equal(
      grid.register("one", "corridor", [{ x: 0, y: 0, connections: mask }]),
      undefined,
    );
    const cell = grid.snapshot()[0];
    assert.equal(cell.connectionMask, mask);
    assert.equal(
      corridorWalls({ x: 0, y: 0, connections: mask }).length,
      4 - [NORTH, EAST, SOUTH, WEST].filter((bit) => mask & bit).length,
    );
    assert.deepEqual(
      cell.directionReferences,
      [NORTH, EAST, SOUTH, WEST].map((bit) => Number(Boolean(mask & bit))),
    );
    grid.release("one");
    assert.equal(grid.size, 0);
  }
});
test("shared cells and direction ownership undo exactly, including shared segments and junctions", () => {
  const grid = new CorridorOccupancyGrid(true),
    a = [
      { x: 0, y: 1, connections: 10 },
      { x: 1, y: 1, connections: 10 },
      { x: 2, y: 1, connections: 10 },
    ],
    b = [
      { x: 1, y: 0, connections: 5 },
      { x: 1, y: 1, connections: 5 },
      { x: 1, y: 2, connections: 5 },
    ];
  grid.register("a", "corridor", a);
  const before = grid.snapshot();
  grid.register("b", "corridor", b);
  assert.equal(grid.size, 5);
  assert.equal(
    grid.snapshot().find((c) => c.x === 1 && c.y === 1)!.connectionMask,
    15,
  );
  grid.register("duplicate-direction", "corridor", [
    { x: 1, y: 1, connections: EAST | WEST },
  ]);
  assert.deepEqual(
    grid.snapshot().find((c) => c.x === 1 && c.y === 1)!.directionReferences,
    [1, 2, 1, 2],
  );
  grid.release("b");
  assert.equal(
    grid.snapshot().find((c) => c.x === 1 && c.y === 1)!.connectionMask,
    10,
  );
  grid.release("duplicate-direction");
  assert.deepEqual(grid.snapshot(), before);
  grid.release("a");
  assert.equal(grid.size, 0);
  assert.equal(grid.pathCellReferences, 0);
  assert.throws(() => grid.release("a"));
});
test("merging restrictions distinguish corridor, door and secret without treating proximity as connection", () => {
  const cell = { x: 2, y: 2, connections: 10 };
  for (const merge of [false, true])
    for (const type of ["corridor", "door", "secret"] as const) {
      const grid = new CorridorOccupancyGrid(merge);
      grid.register("a", "corridor", [cell]);
      const before = grid.snapshot(),
        issue = grid.register("b", type, [cell]);
      assert.equal(Boolean(issue), !(merge && type === "corridor"));
      if (issue) assert.deepEqual(grid.snapshot(), before);
    }
  const secret = new CorridorOccupancyGrid(true);
  secret.register("s1", "secret", [cell]);
  assert.ok(secret.register("s2", "secret", [cell]));
  const grid = new CorridorOccupancyGrid(true);
  grid.register("a", "corridor", [{ x: 0, y: 0, connections: NORTH | SOUTH }]);
  grid.register("b", "corridor", [{ x: 1, y: 0, connections: NORTH | SOUTH }]);
  assert.ok(grid.snapshot().every((c) => !(c.connectionMask & (EAST | WEST))));
});
test("occupancy limits and interruption reject atomically and direct paths use zero cells", () => {
  const grid = new CorridorOccupancyGrid(true, 1);
  assert.equal(grid.register("direct", "door", []), undefined);
  assert.equal(grid.size, 0);
  grid.register("one", "corridor", [{ x: 0, y: 0, connections: 10 }]);
  const before = grid.snapshot();
  assert.equal(
    grid.register("over", "corridor", [{ x: 1, y: 0, connections: 10 }])?.code,
    "ROUTING_TOTAL_CORRIDOR_CELL_LIMIT",
  );
  assert.deepEqual(grid.snapshot(), before);
  assert.ok(
    grid.register("bad", "corridor", [{ x: 1, y: 0, connections: 16 }]),
  );
  assert.ok(
    grid.register("same", "corridor", [
      { x: 1, y: 0, connections: 1 },
      { x: 1, y: 0, connections: 2 },
    ]),
  );
  assert.throws(() =>
    grid.register(
      "interrupt",
      "corridor",
      [{ x: 0, y: 0, connections: 5 }],
      () => {
        throw Error("stop");
      },
    ),
  );
  assert.deepEqual(grid.snapshot(), before);
  assert.throws(() =>
    grid.release("one", () => {
      throw Error("stop");
    }),
  );
  assert.deepEqual(grid.snapshot(), before);
  grid.release("one");
  grid.release("direct");
  assert.equal(grid.size, 0);
});
test("100 fixed random ownership histories agree with independent full Network reconstruction", () => {
  let seed = 821;
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed >>> 8;
  };
  for (let trial = 0; trial < 100; trial++) {
    const grid = new CorridorOccupancyGrid(true),
      contributions: {
        connectionId: string;
        type: "corridor";
        cells: { x: number; y: number; connections: number }[];
      }[] = [];
    for (let i = 0; i < 8; i++) {
      const cells = new Map<
        string,
        { x: number; y: number; connections: number }
      >();
      for (let c = 0; c < 8; c++) {
        const x = next() % 4,
          y = next() % 4;
        cells.set(`${x},${y}`, { x, y, connections: next() % 16 });
      }
      const contribution = {
        connectionId: String(i),
        type: "corridor" as const,
        cells: [...cells.values()],
      };
      contributions.push(contribution);
      assert.equal(
        grid.register(
          contribution.connectionId,
          contribution.type,
          contribution.cells,
        ),
        undefined,
      );
    }
    while (contributions.length) {
      const expected = buildCorridorNetwork(contributions).cells.map((c) => ({
          x: c.x,
          y: c.y,
          connections: c.connections,
          sourceConnectionIds: c.sourceConnectionIds,
        })),
        actual = grid
          .snapshot()
          .map((c) => ({
            x: c.x,
            y: c.y,
            connections: c.connectionMask,
            sourceConnectionIds: c.ownerEdgeKeys,
          }));
      assert.deepEqual(actual, expected);
      const index = next() % contributions.length,
        removed = contributions.splice(index, 1)[0];
      grid.release(removed.connectionId);
    }
    assert.equal(grid.size, 0);
  }
});

test("optional heap spans are balanced and do not change A* results", () => {
  const grid = new SparseOccupancyGrid([]),
    baseline = aStarRoute({ x: 0, y: 0 }, { x: 3, y: 2 }, grid);
  let depth = 0,
    count = 0;
  const observed = aStarRoute({ x: 0, y: 0 }, { x: 3, y: 2 }, grid, {
    onQueueSpan: (phase) => {
      if (phase === "start") {
        depth++;
        count++;
      } else depth--;
      assert.ok(depth === 0 || depth === 1);
    },
  });
  assert.deepEqual(observed, baseline);
  assert.equal(depth, 0);
  assert.ok(count > 0);
});
