import { test } from "node:test";
import assert from "node:assert/strict";
import { placementFixture } from "./fixtures/placementFixture";
import {
  compositionPiece,
  type CompositionFixtureChange,
} from "./fixtures/compositionFixture";
import {
  generateRoomPlacement,
  validateRoomPlacementPlan,
  renderRoomPlacementSvg,
} from "../src/model/generation/placement";
import type { RoomPlacementPlan } from "../src/model/generation/placement";
import { canonicalSerialize } from "../src/model/generation/canonical";
import { createGenerationWorkBudget } from "../src/model/generation/workBudget";
import { PlacementRun } from "../src/model/generation/placement/runtime";
import {
  preparePlacementModel,
  variantKey,
} from "../src/model/generation/placement/model";
import { PlacementState } from "../src/model/generation/placement/state";
import {
  placementRoomOrder,
  placementCoordinateCandidates,
} from "../src/model/generation/placement/candidates";

async function generated(change?: CompositionFixtureChange, seed?: string) {
  const x = await placementFixture(change, seed),
    r = await generateRoomPlacement(x.context, x.composition, x.graph);
  assert.equal(r.status, "success", JSON.stringify(r));
  if (r.status !== "success") throw Error();
  return { ...x, result: r, plan: r.plan };
}
function checkSpacing(plan: RoomPlacementPlan) {
  const c = plan.constraintEvaluation.roomClearanceCells;
  for (let a = 0; a < plan.rooms.length; a++)
    for (let b = a + 1; b < plan.rooms.length; b++)
      for (const p of plan.rooms[a].cells)
        for (const q of plan.rooms[b].cells)
          assert.ok(Math.abs(p.x - q.x) + Math.abs(p.y - q.y) > c);
}
test("single room can use the boundary and leave all unused connectors unavailable", async () => {
  const x = await generated((p, i) => {
    p.scale.roomCount = { min: 1, max: 1 };
    p.scale.maxMapWidthCells = 1;
    p.scale.maxMapHeightCells = 1;
    p.topology.additionalConnectionCount = { min: 0, max: 0 };
    p.topology.connectionTypeWeights = { corridor: 0, door: 0, secret: 0 };
    p.placement.roomClearanceCells = 512;
    i.pieces = [compositionPiece("one", 1, 1, 4)];
  });
  assert.equal(x.plan.rooms[0].x, 0);
  assert.equal(x.plan.connections.length, 0);
  assert.equal(x.plan.referenceAssignment.length, 0);
  assert.equal(x.plan.statistics.availableConnectorCount, 0);
  assert.equal(x.plan.statistics.blockedConnectorCount, 4);
  assert.equal(x.plan.statistics.occupiedRoomCells, 1);
});
test("all graph styles, cycles, secret edges and non-facing manual connectors preserve the graph", async () => {
  for (const style of [
    "linear",
    "branching",
    "loop-rich",
    "hub-and-spoke",
    "mixed",
  ] as const) {
    const x = await generated((p) => {
      p.topology.style = style;
      p.topology.additionalConnectionCount = { min: 2, max: 2 };
      p.topology.connectionTypeWeights = { corridor: 1, door: 1, secret: 100 };
    });
    assert.equal(x.plan.connections.length, x.graph.edges.length);
    assert.deepEqual(
      x.plan.connections.map((e) => e.edgeKey),
      x.graph.edges.map((e) => e.key),
    );
    assert.equal(x.plan.referenceAssignment.length, x.graph.edges.length);
    checkSpacing(x.plan);
    assert.equal(
      (
        await validateRoomPlacementPlan(
          x.context,
          x.composition,
          x.graph,
          x.plan,
        )
      ).valid,
      true,
    );
  }
  const x = await generated((p, i) => {
    p.scale.roomCount = { min: 2, max: 2 };
    p.placement.allowedRotations = [0];
    p.topology.additionalConnectionCount = { min: 0, max: 0 };
    i.pieces = [compositionPiece("north", 1, 1, 1)];
  });
  assert.ok(x.plan.rooms.every((r) => r.connectors[0].direction === "north"));
  assert.ok(x.plan.connections[0].candidates.length > 0);
});
test("distance cell count limit is respected including its one-cell boundary", async () => {
  const x = await generated((p, i) => {
    p.scale.roomCount = { min: 2, max: 2 };
    p.routing.maxCorridorLengthCells = 1;
    p.topology.additionalConnectionCount = { min: 0, max: 0 };
    p.placement.roomClearanceCells = 1;
    i.pieces = [compositionPiece("one", 1, 1, 4)];
  });
  assert.ok(
    x.plan.connections[0].candidates.every((p) => p.distanceLowerBound <= 1),
  );
  checkSpacing(x.plan);
  assert.equal(x.plan.constraintEvaluation.routing, "not-evaluated");
  assert.equal(
    x.plan.constraintEvaluation.maxTotalCorridorCells,
    "not-evaluated",
  );
});
test("candidate origins are unique and bounded; future requirements and snapshots survive repeated undo", async () => {
  const x = await placementFixture(),
    run = new PlacementRun(x.context),
    model = await preparePlacementModel(x.context, x.composition, x.graph, run),
    s = new PlacementState(model, run),
    room = placementRoomOrder(s)[0],
    piece = room.pieces[0],
    v = model.variants.get(
      variantKey(piece.pieceId, piece.variants[0].rotation),
    )!,
    rng = await x.context.randomStreams.create(["candidate-test"]);
  const coords = placementCoordinateCandidates(s, room, v, rng);
  assert.ok(coords.length > 1 && coords.length <= 96);
  assert.equal(new Set(coords.map((p) => `${p.x},${p.y}`)).size, coords.length);
  assert.deepEqual(
    coords,
    placementCoordinateCandidates(
      s,
      room,
      v,
      await x.context.randomStreams.create(["candidate-test"]),
    ),
  );
  for (let i = 0; i < 3; i++) {
    const start = run.metrics.workUnits;
    assert.equal(s.tryPlace(room.vertex.roomKey, v, 10, 10), undefined);
    const next = placementRoomOrder(s)[0],
      p = next.pieces[0],
      variant = model.variants.get(
        variantKey(p.pieceId, p.variants[0].rotation),
      )!;
    assert.equal(
      s.tryPlace(next.vertex.roomKey, variant, 10, 10)?.code,
      "PLACEMENT_ROOM_COLLISION",
    );
    assert.equal(s.placements.size, 1);
    s.undo(room.vertex.roomKey);
    assert.equal(s.occupiedCellCount, 0);
    assert.deepEqual(s.occupiedBounds, { x: 0, y: 0, w: 0, h: 0 });
    assert.ok(run.metrics.workUnits > start);
  }
});
test("strict validator rebuilds geometry and rejects forged metadata, candidates, coordinates and aggregates", async () => {
  const x = await generated();
  const mutations: ((p: RoomPlacementPlan) => void)[] = [
    (p) => (p.schemaVersion = "bad" as never),
    (p) => (p.placementVersion = "bad" as never),
    (p) => (p.compositionIdentity = "bad"),
    (p) => (p.graphIdentity = "bad"),
    (p) => (p.inputFingerprint.value = "bad"),
    (p) => (p.execution.seed = "bad"),
    (p) => (p.execution.graphVersion = "bad" as never),
    (p) => p.execution.graphAttemptIndex++,
    (p) => p.execution.compositionAttemptIndex++,
    (p) => (p.execution.placementAttemptIndex = -1),
    (p) => p.mapBounds.width++,
    (p) => p.rooms.pop(),
    (p) => p.rooms.push(p.rooms[0]),
    (p) => (p.rooms[0].pieceId = "not-candidate"),
    (p) => (p.rooms[0].rotation = 45 as never),
    (p) => (p.rooms[0].x = 0.5),
    (p) => (p.rooms[0].x = -1),
    (p) => p.rooms[0].cells[0].x++,
    (p) => p.rooms[0].bounds.w++,
    (p) => p.rooms[0].connectors[0].boundary.x++,
    (p) => (p.rooms[0].connectors[0].direction = "west"),
    (p) => p.connections.pop(),
    (p) => (p.connections[0].candidates = []),
    (p) => (p.connections[0].candidates[0].distanceLowerBound = 999),
    (p) => p.referenceAssignment.pop(),
    (p) => Object.assign(p.referenceAssignment[0], { extra: true }),
    (p) => (p.referenceAssignment[0].sourceConnectorId = "bad"),
    (p) => p.occupiedBounds.w++,
    (p) => p.statistics.occupiedRoomCells++,
    (p) => p.constraintEvaluation.roomClearanceCells++,
    (p) => (p.constraintEvaluation.routing = "generated" as never),
  ];
  for (const mutate of mutations) {
    const p = structuredClone(x.plan);
    mutate(p);
    const v = await validateRoomPlacementPlan(
      x.context,
      x.composition,
      x.graph,
      p,
    );
    assert.equal(v.valid, false, mutate.toString());
    assert.equal(v.metrics.randomWords, 0);
  }
  const reversed = structuredClone(x.plan);
  reversed.rooms.reverse();
  reversed.connections.reverse();
  reversed.referenceAssignment.reverse();
  for (const r of reversed.rooms) {
    r.cells.reverse();
    r.connectors.reverse();
  }
  for (const e of reversed.connections) e.candidates.reverse();
  assert.equal(
    (
      await validateRoomPlacementPlan(
        x.context,
        x.composition,
        x.graph,
        reversed,
      )
    ).valid,
    true,
  );
});
test("upstream invalidity is rejected before placement and inputs remain frozen and unchanged", async () => {
  const x = await generated(),
    before = canonicalSerialize({
      snapshot: x.context.recipe.inputSnapshot,
      composition: x.composition,
      graph: x.graph,
    });
  const bad = structuredClone(x.graph);
  bad.vertices[0].degree++;
  const r = await generateRoomPlacement(x.context, x.composition, bad);
  assert.equal(r.status, "invalid-input");
  assert.equal(r.metrics.placementCandidateEvaluations, 0);
  assert.ok(!("plan" in r));
  assert.equal(
    before,
    canonicalSerialize({
      snapshot: x.context.recipe.inputSnapshot,
      composition: x.composition,
      graph: x.graph,
    }),
  );
  assert.ok(Object.isFrozen(x.plan.rooms[0].cells[0]));
});
test("shared budget, candidate cap, cancellation and invalid options never return partial plans", async () => {
  const x = await placementFixture(),
    budget = createGenerationWorkBudget(100);
  budget.consume(5);
  const r = await generateRoomPlacement(x.context, x.composition, x.graph, {
    budget,
  });
  assert.equal(r.status, "budget-exceeded");
  assert.equal(budget.used, r.metrics.workUnits + 5);
  assert.ok(!("plan" in r));
  assert.equal(
    (
      await generateRoomPlacement(x.context, x.composition, x.graph, {
        signal: { aborted: true },
      })
    ).status,
    "cancelled",
  );
  let reads = 0;
  const cancel = await generateRoomPlacement(
    x.context,
    x.composition,
    x.graph,
    {
      signal: {
        get aborted() {
          return ++reads > 1000;
        },
      },
    },
  );
  assert.equal(cancel.status, "cancelled");
  assert.ok(cancel.metrics.workUnits > 0);
  for (const options of [
    { attemptIndex: -1 },
    { budget: { limit: 1, remaining: 1, used: 0, consume: () => true } },
    { signal: { aborted: "bad" } },
  ])
    assert.equal(
      (
        await generateRoomPlacement(
          x.context,
          x.composition,
          x.graph,
          options as never,
        )
      ).status,
      "invalid-input",
    );
  assert.equal(
    (await generateRoomPlacement({} as never, x.composition, x.graph)).status,
    "invalid-input",
  );
  const capped = await placementFixture((p) => {
    p.limits.maxPlacementAttempts = 1;
  });
  const cap = await generateRoomPlacement(
    capped.context,
    capped.composition,
    capped.graph,
  );
  assert.equal(cap.status, "search-exhausted");
  assert.equal(cap.metrics.placementCandidateEvaluations, 1);
  assert.ok(!("plan" in cap));
});
test("only safe global bounds yield proven-impossible; finite sampled search failures remain distinct", async () => {
  const x = await placementFixture((p) => {
    p.scale.maxMapWidthCells = 4;
    p.scale.maxMapHeightCells = 4;
    p.scale.roomCount = { min: 2, max: 2 };
    p.topology.additionalConnectionCount = { min: 0, max: 0 };
    p.placement.roomClearanceCells = 6;
  });
  const r = await generateRoomPlacement(x.context, x.composition, x.graph);
  assert.equal(r.status, "proven-impossible");
  assert.equal(r.metrics.placementCandidateEvaluations, 0);
  const impossible = await placementFixture((p, i) => {
    p.scale.maxMapWidthCells = 4;
    p.scale.maxMapHeightCells = 4;
    p.scale.roomCount = { min: 3, max: 3 };
    p.topology.additionalConnectionCount = { min: 0, max: 0 };
    p.placement.roomClearanceCells = 4;
    p.limits.maxPlacementAttempts = 30;
    i.pieces = [compositionPiece("one", 1, 1, 4)];
  });
  const failed = await generateRoomPlacement(
    impossible.context,
    impossible.composition,
    impossible.graph,
  );
  assert.ok(
    ["search-exhausted", "budget-exceeded"].includes(failed.status),
    JSON.stringify(failed),
  );
  assert.ok(!("plan" in failed));
});
test("placement replay isolates all stage streams, ignores current time and UUID, and accepts reordered upstream arrays", async () => {
  const x = await generated(),
    stream = await x.context.randomStreams.create(["routing"]);
  for (let i = 0; i < 100; i++) stream.nextUint32();
  const c = structuredClone(x.composition),
    g = structuredClone(x.graph);
  c.rooms.reverse();
  g.vertices.reverse();
  g.edges.reverse();
  const r = await generateRoomPlacement(x.context, c, g);
  assert.equal(r.status, "success");
  if (r.status === "success")
    assert.equal(canonicalSerialize(r.plan), canonicalSerialize(x.plan));
  const now = Date.now,
    uuid = crypto.randomUUID;
  try {
    Date.now = () => {
      throw Error("clock");
    };
    crypto.randomUUID = () => {
      throw Error("uuid");
    };
    assert.equal(
      (await generateRoomPlacement(x.context, x.composition, x.graph)).status,
      "success",
    );
  } finally {
    Date.now = now;
    crypto.randomUUID = uuid;
  }
  const a = await generateRoomPlacement(x.context, x.composition, x.graph, {
      attemptIndex: 7,
    }),
    b = await generateRoomPlacement(x.context, x.composition, x.graph, {
      attemptIndex: 7,
    });
  assert.deepEqual(a, b);
  if (a.status === "success")
    assert.equal(a.plan.execution.placementAttemptIndex, 7);
});
test("GM debug SVG includes geometry, layers and escaped labels", async () => {
  const x = await generated((p, i) => {
    i.roomThemes.forEach((t) => (t.name = '<script>"&name'));
  });
  const svg = renderRoomPlacementSvg(x.context, x.plan, { clearance: true });
  assert.match(svg, /<svg/);
  assert.match(svg, /room-0001/);
  assert.match(svg, /&lt;script&gt;/);
  assert.ok(!svg.includes("<script>"));
  assert.match(svg, /通路未生成/);
  assert.ok(
    renderRoomPlacementSvg(x.context, x.plan, {
      grid: false,
      labels: false,
      connectors: false,
      bounds: false,
      logicalEdges: false,
    }).length < svg.length,
  );
});

test("piece choice backtracks to a smaller eligible candidate without relaxing the actual floor-cell cap", async () => {
  const x = await generated((p, i) => {
    p.scale.roomCount = { min: 4, max: 4 };
    p.scale.maxMapWidthCells = 4;
    p.scale.maxMapHeightCells = 4;
    p.scale.maxTotalOccupiedRoomCells = 10;
    p.topology.additionalConnectionCount = { min: 0, max: 0 };
    p.placement.pieceWeights = [{ definitionId: "large", weight: 1000000 }];
    i.pieces = [
      compositionPiece("small", 1, 1, 4),
      compositionPiece("large", 3, 3, 4),
    ];
  });
  assert.ok(x.plan.rooms.every((r) => r.pieceId === "small"));
  assert.equal(x.plan.statistics.occupiedRoomCells, 4);
  assert.ok(x.result.metrics.prunedBranches > 0);
});
test("a dense successful search restores occupancy, bounds and connector domains through actual backtracking", async () => {
  const x = await generated((p, i) => {
    p.scale.roomCount = { min: 8, max: 8 };
    p.scale.maxMapWidthCells = 10;
    p.scale.maxMapHeightCells = 10;
    p.topology.style = "mixed";
    p.topology.additionalConnectionCount = { min: 1, max: 2 };
    p.limits.maxTotalWorkUnits = 1000000;
    p.limits.maxPlacementAttempts = 50000;
    i.pieces = [compositionPiece("ports", 2, 2, 4)];
  }, "placement-performance");
  assert.ok(x.result.metrics.backtrackSteps > 0);
  checkSpacing(x.plan);
  assert.equal(
    (await validateRoomPlacementPlan(x.context, x.composition, x.graph, x.plan))
      .valid,
    true,
  );
});
test("finite physical failure retries the same graph and bounds full restarts and safe-integer attempt overflow", async () => {
  const x = await placementFixture((p, i) => {
    p.scale.roomCount = { min: 2, max: 2 };
    p.scale.maxMapWidthCells = 2;
    p.scale.maxMapHeightCells = 2;
    p.placement.allowedRotations = [0];
    p.placement.roomClearanceCells = 1;
    p.topology.additionalConnectionCount = { min: 0, max: 0 };
    i.pieces = [compositionPiece("north", 1, 1, 1)];
  });
  const r = await generateRoomPlacement(x.context, x.composition, x.graph);
  assert.equal(r.status, "search-exhausted", JSON.stringify(r));
  assert.equal(r.metrics.attempts, 8);
  assert.ok(r.metrics.backtrackSteps > 1);
  const last = await generateRoomPlacement(x.context, x.composition, x.graph, {
    attemptIndex: Number.MAX_SAFE_INTEGER,
  });
  assert.equal(last.status, "search-exhausted");
  assert.equal(last.metrics.attempts, 1);
});
