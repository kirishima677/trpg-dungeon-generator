import { test } from "node:test";
import assert from "node:assert/strict";
import { placementFixture } from "./fixtures/placementFixture";
import { compositionPiece } from "./fixtures/compositionFixture";
import { PlacementRun } from "../src/model/generation/placement/runtime";
import {
  preparePlacementModel,
  variantKey,
} from "../src/model/generation/placement/model";
import { PlacementState } from "../src/model/generation/placement/state";
import {
  classifyConnector,
  isPhysicalEvaluation,
} from "../src/model/generation/placement/connectors";
import {
  PlacementOccupancyGrid,
  preparePlacementVariant,
  placePreparedVariant,
  connectorDistanceLowerBound,
  FreeSpaceConnectivity,
  findConnectorAssignment,
  isReferenceAssignmentValid,
} from "../src/model/generation/placement";
import { canMatchDistinctRequirements } from "../src/model/generation/graph/connectorMatching";
import type { PlannedConnectionCandidates } from "../src/model/generation/placement";

test("free, boundary, self and other-room blocked connector states are distinct", () => {
  const piece = compositionPiece("one", 1, 1, 4),
    v = preparePlacementVariant(piece, 0, ["corridor"]),
    r = placePreparedVariant(v, "a", null, 0, 0),
    grid = new PlacementOccupancyGrid({ width: 5, height: 5 });
  grid.occupy("a", r.cells);
  assert.equal(
    classifyConnector(r.connectors[0], grid).availability,
    "out-of-bounds",
  );
  assert.equal(classifyConnector(r.connectors[1], grid).availability, "free");
  grid.occupy("b", [{ x: 1, y: 0 }]);
  assert.equal(
    classifyConnector(r.connectors[1], grid).availability,
    "blocked-by-room",
  );
  assert.equal(
    classifyConnector({ ...r.connectors[1], outside: { x: 0, y: 0 } }, grid)
      .availability,
    "self-blocked",
  );
});
test("distance lower bounds use corridor cell count, including one shared outside cell and zero-cell direct joins", () => {
  const p = compositionPiece("one", 1, 1, 4),
    v = preparePlacementVariant(p, 0, ["corridor"]),
    a = placePreparedVariant(v, "a", null, 0, 1);
  const east = a.connectors.find((c) => c.direction === "east")!;
  for (const [x, expected] of [
    [1, 0],
    [2, 1],
    [3, 2],
    [5, 4],
  ]) {
    const b = placePreparedVariant(v, "b", null, x, 1),
      west = b.connectors.find((c) => c.direction === "west")!,
      result = connectorDistanceLowerBound(east, west);
    assert.equal(result.distanceLowerBound, expected);
    assert.equal(result.direct, x === 1);
  }
});
test("free-space labels detect separated components and invalidate after occupancy rollback", async () => {
  const x = await placementFixture(),
    run = new PlacementRun(x.context),
    grid = new PlacementOccupancyGrid({ width: 5, height: 5 }),
    free = new FreeSpaceConnectivity(grid);
  grid.occupy(
    "wall",
    Array.from({ length: 5 }, (_, y) => ({ x: 2, y })),
  );
  assert.equal(free.same({ x: 1, y: 2 }, { x: 3, y: 2 }, run), false);
  const visits = run.metrics.floodFillVisitedCells;
  assert.equal(free.same({ x: 0, y: 0 }, { x: 1, y: 4 }, run), true);
  assert.equal(run.metrics.floodFillVisitedCells, visits);
  grid.release("wall");
  assert.equal(free.same({ x: 1, y: 2 }, { x: 3, y: 2 }, run), true);
  assert.ok(run.metrics.floodFillVisitedCells > visits);
});
test("global pair CSP rejects an odd-cycle conflict that passes every individual room matching", async () => {
  const x = await placementFixture(),
    run = new PlacementRun(x.context),
    pair = (a: string, b: string) => ({
      sourceConnectorId: a,
      targetConnectorId: b,
      direct: false,
      distanceLowerBound: 1,
      routingFeasibility: "potentially-reachable" as const,
    });
  const edges: PlannedConnectionCandidates[] = [
    ["ab", "a", "b"],
    ["bc", "b", "c"],
    ["ac", "a", "c"],
  ].map(([edgeKey, sourceRoomKey, targetRoomKey]) => ({
    edgeKey,
    sourceRoomKey,
    targetRoomKey,
    type: "corridor",
    candidates: [pair("0", "0"), pair("1", "1")],
  }));
  for (const room of ["a", "b", "c"]) {
    const req = edges.filter(
      (e) => e.sourceRoomKey === room || e.targetRoomKey === room,
    );
    assert.equal(
      canMatchDistinctRequirements(req, [{ id: "0" }, { id: "1" }], () => true),
      true,
    );
  }
  assert.equal(findConnectorAssignment(edges, run), undefined);
  assert.ok(run.metrics.backtrackSteps > 0);
  edges[2].candidates = [pair("0", "1"), pair("1", "0")];
  const witness = findConnectorAssignment(edges, run)!;
  assert.equal(witness.length, 3);
  assert.equal(isReferenceAssignmentValid(edges, witness), true);
  const bad = structuredClone(witness);
  bad[0].sourceConnectorId = "missing";
  assert.equal(isReferenceAssignmentValid(edges, bad), false);
});
test("physical matching supports direct joins, applies clearance and checks all already placed neighbors", async () => {
  const x = await placementFixture((p, i) => {
      p.scale.roomCount = { min: 2, max: 2 };
      p.topology.additionalConnectionCount = { min: 0, max: 0 };
      p.placement.roomClearanceCells = 0;
      i.pieces = [compositionPiece("one", 1, 1, 4)];
    }),
    run = new PlacementRun(x.context),
    model = await preparePlacementModel(x.context, x.composition, x.graph, run),
    s = new PlacementState(model, run),
    v = model.variants.get(variantKey("one", 0))!;
  assert.equal(s.tryPlace("room-0001", v, 0, 1), undefined);
  assert.equal(s.tryPlace("room-0002", v, 1, 1), undefined);
  const physical = s.complete();
  assert.ok(isPhysicalEvaluation(physical));
  if (isPhysicalEvaluation(physical))
    assert.ok(
      physical.connections[0].candidates.some(
        (p) => p.direct && p.distanceLowerBound === 0,
      ),
    );
  s.undo("room-0002");
  s.undo("room-0001");
  assert.equal(s.occupiedCellCount, 0);
});

test("physical rejection restores the grid and clearance; global CSP uses the same backtrack limit", async () => {
  const x = await placementFixture((p, i) => {
      p.scale.roomCount = { min: 2, max: 2 };
      p.scale.maxMapWidthCells = 2;
      p.scale.maxMapHeightCells = 2;
      p.placement.allowedRotations = [0];
      p.topology.additionalConnectionCount = { min: 0, max: 0 };
      p.limits.maxBacktrackSteps = 1;
      i.pieces = [compositionPiece("north", 1, 1, 1)];
    }),
    run = new PlacementRun(x.context),
    model = await preparePlacementModel(x.context, x.composition, x.graph, run),
    state = new PlacementState(model, run),
    v = model.variants.get(variantKey("north", 0))!;
  assert.equal(
    state.tryPlace("room-0001", v, 0, 0)?.code,
    "PLACEMENT_CONNECTOR_ASSIGNMENT_INFEASIBLE",
  );
  assert.equal(state.grid.size, 0);
  assert.equal(state.placements.size, 0);
  assert.equal(state.grid.clearanceCount({ x: 0, y: 0 }), 0);
  assert.deepEqual(state.occupiedBounds, { x: 0, y: 0, w: 0, h: 0 });
  const edges: PlannedConnectionCandidates[] = [
    ["ab", "a", "b"],
    ["bc", "b", "c"],
    ["ac", "a", "c"],
  ].map(([edgeKey, sourceRoomKey, targetRoomKey]) => ({
    edgeKey,
    sourceRoomKey,
    targetRoomKey,
    type: "corridor",
    candidates: ["0", "1"].map((id) => ({
      sourceConnectorId: id,
      targetConnectorId: id,
      direct: false,
      distanceLowerBound: 1,
      routingFeasibility: "not-evaluated",
    })),
  }));
  assert.throws(
    () => findConnectorAssignment(edges, run),
    (error: unknown) =>
      error instanceof Error && error.message.includes("巻き戻し上限"),
  );
  assert.equal(run.metrics.backtrackSteps, 1);
});

test("pair CSP agrees with independent brute-force enumeration of 100 small correlated domains", async () => {
  const x = await placementFixture();
  let seed = 812;
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed >>> 8;
  };
  for (let trial = 0; trial < 100; trial++) {
    const edges: PlannedConnectionCandidates[] = [
      ["ab", "a", "b"],
      ["bc", "b", "c"],
      ["ac", "a", "c"],
    ].map(([edgeKey, sourceRoomKey, targetRoomKey]) => ({
      edgeKey,
      sourceRoomKey,
      targetRoomKey,
      type: "door",
      candidates: ["0", "1"].flatMap((a) =>
        ["0", "1"].flatMap((b) =>
          next() % 3
            ? [
                {
                  sourceConnectorId: a,
                  targetConnectorId: b,
                  direct: false,
                  distanceLowerBound: 1,
                  routingFeasibility: "not-evaluated" as const,
                },
              ]
            : [],
        ),
      ),
    }));
    const used = new Set<string>();
    const brute = (i: number): boolean =>
      i === edges.length ||
      edges[i].candidates.some((p) => {
        const a = `${edges[i].sourceRoomKey}:${p.sourceConnectorId}`,
          b = `${edges[i].targetRoomKey}:${p.targetConnectorId}`;
        if (used.has(a) || used.has(b)) return false;
        used.add(a);
        used.add(b);
        const result = brute(i + 1);
        used.delete(a);
        used.delete(b);
        return result;
      });
    const possible = brute(0),
      assignment = findConnectorAssignment(edges, new PlacementRun(x.context));
    assert.equal(assignment !== undefined, possible);
    if (assignment)
      assert.equal(isReferenceAssignmentValid(edges, assignment), true);
  }
});
test("distance lower bounds exactly match existing corridor cell expansion for straight and direct joins", async () => {
  const { generateCorridorCells } = await import(
    "../src/editor/connectors/corridor/corridorGeometry"
  );
  const { SparseOccupancyGrid } = await import(
    "../src/editor/connectors/routing/occupancyGrid"
  );
  const v = preparePlacementVariant(compositionPiece("one", 1, 1, 4), 0, [
    "corridor",
  ]);
  const a = placePreparedVariant(v, "a", null, 0, 1),
    east = a.connectors.find((c) => c.direction === "east")!;
  for (const x of [1, 2, 3, 5]) {
    const b = placePreparedVariant(v, "b", null, x, 1),
      west = b.connectors.find((c) => c.direction === "west")!,
      geometry = {
        from: { position: east.boundary, direction: east.direction },
        to: { position: west.boundary, direction: west.direction },
      },
      corridor = generateCorridorCells(
        { points: [east.boundary, west.boundary] },
        geometry,
        new SparseOccupancyGrid([...a.cells, ...b.cells]),
      );
    assert.equal(corridor.status, "success");
    if (corridor.status === "success")
      assert.equal(
        corridor.cells.length,
        connectorDistanceLowerBound(east, west).distanceLowerBound,
      );
  }
});
