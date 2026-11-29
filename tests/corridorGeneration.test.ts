import { test } from "node:test";
import assert from "node:assert/strict";
import { corridorFixture } from "./fixtures/corridorFixture";
import {
  fixedRoutingFixture,
  greedyRoutingFixture,
  singleCellPiece,
} from "./fixtures/fixedRoutingFixture";
import {
  generateCorridors,
  validateCorridorPlan,
} from "../src/model/generation/corridors";
import type { CorridorPlan } from "../src/model/generation/corridors";
import { canonicalSerialize } from "../src/model/generation/canonical";
import { createGenerationWorkBudget } from "../src/model/generation/workBudget";
import { RoutingRun } from "../src/model/generation/corridors/runtime";
import { prepareCorridorModel } from "../src/model/generation/corridors/model";
import { CorridorSearchState } from "../src/model/generation/corridors/state";
import { corridorPathCandidates } from "../src/model/generation/corridors/paths";

async function generated() {
  const x = await corridorFixture(),
    r = await generateCorridors(x.context, x.composition, x.graph, x.placement);
  assert.equal(r.status, "success", JSON.stringify(r));
  if (r.status !== "success") throw Error();
  return { ...x, result: r, plan: r.plan };
}
test("all graph edges, final assignments and physical normal reachability are verified", async () => {
  const x = await generated();
  assert.deepEqual(
    x.plan.connections.map((e) => e.edgeKey),
    x.graph.edges.map((e) => e.key),
  );
  assert.equal(x.plan.statistics.normalPhysicallyConnected, true);
  assert.equal(
    (
      await validateCorridorPlan(
        x.context,
        x.composition,
        x.graph,
        x.placement,
        x.plan,
      )
    ).valid,
    true,
  );
  assert.ok(Object.isFrozen(x.plan.network.cells));
  const ports = new Set<string>();
  for (const r of x.plan.connections)
    for (const [room, id] of [
      [r.sourceRoomKey, r.sourceConnectorId],
      [r.targetRoomKey, r.targetConnectorId],
    ]) {
      const key = JSON.stringify([room, id]);
      assert.ok(!ports.has(key));
      ports.add(key);
    }
});
test("single room and all-direct physical graphs need no corridor cells or random words", async () => {
  const single = await fixedRoutingFixture(
      1,
      1,
      [{ piece: singleCellPiece("single", []), x: 0, y: 0 }],
      [],
    ),
    s = await generateCorridors(
      single.context,
      single.composition,
      single.graph,
      single.placement,
    );
  assert.equal(s.status, "success");
  if (s.status === "success") {
    assert.equal(s.plan.network.cells.length, 0);
    assert.equal(s.plan.statistics.averagePathLength, 0);
    assert.equal(s.metrics.randomWords, 0);
  }
  const x = await fixedRoutingFixture(
      2,
      1,
      [
        { piece: singleCellPiece("a", ["east"]), x: 0, y: 0 },
        { piece: singleCellPiece("b", ["west"]), x: 1, y: 0 },
      ],
      [[0, 1, "door"]],
    ),
    r = await generateCorridors(x.context, x.composition, x.graph, x.placement);
  assert.equal(r.status, "success");
  if (r.status === "success") {
    assert.equal(r.plan.statistics.directConnectionCount, 1);
    assert.equal(r.plan.network.cells.length, 0);
    assert.equal(r.plan.network.openings.length, 0);
    assert.equal(r.metrics.randomWords, 0);
  }
});
test("one exterior cell counts as one; per-path and total-cell equality boundaries are inclusive", async () => {
  const x = await fixedRoutingFixture(
      3,
      1,
      [
        { piece: singleCellPiece("a", ["east"]), x: 0, y: 0 },
        { piece: singleCellPiece("b", ["west"]), x: 2, y: 0 },
      ],
      [[0, 1, "corridor"]],
      (p) => {
        p.routing.maxCorridorLengthCells = 1;
        p.routing.maxTotalCorridorCells = 1;
      },
    ),
    r = await generateCorridors(x.context, x.composition, x.graph, x.placement);
  assert.equal(r.status, "success", JSON.stringify(r));
  if (r.status === "success") {
    assert.equal(r.plan.statistics.totalPathCellCount, 1);
    assert.equal(r.plan.statistics.uniqueCorridorCellCount, 1);
    assert.equal(r.plan.network.cells[0].connections, 10);
  }
});
test("greedy shortest-path failure is solved by ripping up and rerouting the same Connector pair", async () => {
  const x = await greedyRoutingFixture(false, "greedy-0"),
    run = new RoutingRun(x.context),
    model = await prepareCorridorModel(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      run,
    ),
    state = new CorridorSearchState(model, run),
    edge = model.edges[0],
    first = corridorPathCandidates(state, edge, edge.candidates[0]).next()
      .value!;
  assert.equal(first.geometry.kind, "corridor-path");
  assert.equal(state.register(first), undefined);
  const last = model.edges[2];
  assert.equal(state.livePairs(last).length, 0);
  const blocked = corridorPathCandidates(
    state,
    last,
    last.candidates[0],
  ).next();
  assert.equal(blocked.done, true);
  state.release(edge.edgeKey);
  assert.equal(state.livePairs(last).length, 1);
  assert.equal(state.usedPorts.size, 0);
  assert.equal(state.occupancy.size, 0);
  const r = await generateCorridors(
    x.context,
    x.composition,
    x.graph,
    x.placement,
  );
  assert.equal(r.status, "success", JSON.stringify(r));
  if (r.status !== "success") throw Error();
  assert.ok(r.metrics.alternativePathsGenerated >= 1);
  assert.ok(r.metrics.releasedRouteCount >= 1);
  assert.ok(r.metrics.rerouteCount >= 1);
  assert.ok(r.metrics.backtrackSteps >= 1);
  assert.equal(
    r.plan.connections[0].sourceConnectorId,
    first.sourceConnectorId,
  );
  assert.equal(
    r.plan.connections[0].targetConnectorId,
    first.targetConnectorId,
  );
  assert.notEqual(
    canonicalSerialize(r.plan.connections[0].geometry),
    canonicalSerialize(first.geometry),
  );
  assert.equal(
    (
      await validateCorridorPlan(
        x.context,
        x.composition,
        x.graph,
        x.placement,
        r.plan,
      )
    ).valid,
    true,
  );
  // Independent fixed witness: both routes are simple, disjoint, within the cap.
  const witnessA = [
      { x: 3, y: 1 },
      { x: 3, y: 2 },
      { x: 2, y: 2 },
      { x: 1, y: 2 },
      { x: 0, y: 2 },
      { x: 0, y: 1 },
    ],
    witnessB = [
      { x: 2, y: 0 },
      { x: 2, y: 1 },
    ];
  assert.ok(witnessA.length <= 7 && witnessB.length <= 7);
  assert.equal(
    new Set([...witnessA, ...witnessB].map((p) => `${p.x},${p.y}`)).size,
    8,
  );
});
test("merging changes only permitted physical connectivity and records forbidden-theme shortcuts as warnings", async () => {
  const x = await greedyRoutingFixture(true, "greedy-0", (p) => {
      p.roomComposition.adjacencyRules = [
        {
          id: "forbid-ad",
          sourceRoomThemeId: "theme-0",
          targetRoomThemeId: "theme-3",
          relation: "forbidden",
        },
      ];
    }),
    r = await generateCorridors(x.context, x.composition, x.graph, x.placement);
  assert.equal(r.status, "success");
  if (r.status !== "success") throw Error();
  assert.ok(r.plan.statistics.sharedCorridorCellCount > 0);
  assert.ok(r.plan.statistics.additionalPhysicalAdjacencyCount > 0);
  assert.ok(
    r.diagnostics.some(
      (d) => d.code === "ROUTING_ADDITIONAL_PHYSICAL_ADJACENCY",
    ),
  );
  assert.equal(r.plan.connections.length, x.graph.edges.length);
  assert.ok(r.plan.statistics.forbiddenThemePhysicalAdjacencyCount > 0);
  assert.ok(
    r.diagnostics.some(
      (d) => d.code === "ROUTING_FORBIDDEN_THEME_PHYSICAL_ADJACENCY",
    ),
  );
});
test("strict independent validator rejects forged routes, ownership, masks, adjacency and metadata without RNG", async () => {
  const x = await generated(),
    mutations: ((p: CorridorPlan) => void)[] = [
      (p) => (p.schemaVersion = "bad" as never),
      (p) => (p.routingVersion = "bad" as never),
      (p) => (p.placementIdentity = "bad"),
      (p) => (p.graphIdentity = "bad"),
      (p) => (p.compositionIdentity = "bad"),
      (p) => (p.inputFingerprint.value = "bad"),
      (p) => (p.execution.seed = "bad"),
      (p) => (p.execution.routingAttemptIndex = -1),
      (p) => p.execution.placementAttemptIndex++,
      (p) => p.mapBounds.width++,
      (p) => Object.assign(p.connections[0], { extra: "unknown" }),
      (p) => Object.assign(p.connections[0].geometry, { extra: "unknown" }),
      (p) => {
        if (p.connections[0].geometry.kind === "corridor-path")
          Object.assign(p.connections[0].geometry.cells[0], {
            extra: "unknown",
          });
      },
      (p) => p.connections.pop(),
      (p) => p.connections.push(p.connections[0]),
      (p) => (p.connections[0].sourceRoomKey = "bad"),
      (p) => (p.connections[0].sourceConnectorId = "bad"),
      (p) => (p.connections[0].type = "secret"),
      (p) => (p.connections[0].geometry = { kind: "direct" }),
      (p) => {
        if (p.connections[0].geometry.kind === "corridor-path")
          p.connections[0].geometry.cells[0].x++;
      },
      (p) => {
        if (p.connections[0].geometry.kind === "corridor-path")
          p.connections[0].geometry.cells.reverse();
      },
      (p) => p.network.cells.pop(),
      (p) => (p.network.cells[0].connections ^= 1),
      (p) => (p.network.cells[0].sourceConnectionIds = ["bad"]),
      (p) => (p.network.cells[0].layer = "secret"),
      (p) => p.network.openings.pop(),
      (p) => p.physicalAdjacency.pop(),
      (p) => p.statistics.uniqueCorridorCellCount++,
      (p) => (p.statistics.normalPhysicallyConnected = false),
      (p) =>
        (p.constraintEvaluation.allowCorridorMerging =
          !p.constraintEvaluation.allowCorridorMerging),
    ];
  for (const mutate of mutations) {
    const p = structuredClone(x.plan);
    mutate(p);
    const v = await validateCorridorPlan(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      p,
    );
    assert.equal(v.valid, false, mutate.toString());
    assert.equal(v.metrics.randomWords, 0);
  }
  const reverse = structuredClone(x.plan);
  reverse.connections.reverse();
  reverse.network.cells.reverse();
  reverse.network.openings.reverse();
  reverse.physicalAdjacency.reverse();
  for (const c of reverse.network.cells) c.sourceConnectionIds.reverse();
  assert.equal(
    (
      await validateCorridorPlan(
        x.context,
        x.composition,
        x.graph,
        x.placement,
        reverse,
      )
    ).valid,
    true,
  );
});
test("Replay is immutable, isolated from later streams, independent of time, UUID and upstream array order", async () => {
  const x = await generated(),
    before = canonicalSerialize({
      snapshot: x.context.recipe.inputSnapshot,
      c: x.composition,
      g: x.graph,
      p: x.placement,
    }),
    stream = await x.context.randomStreams.create(["factions"]);
  for (let i = 0; i < 100; i++) stream.nextUint32();
  const p = structuredClone(x.placement);
  p.rooms.reverse();
  p.connections.reverse();
  p.referenceAssignment.reverse();
  const r = await generateCorridors(x.context, x.composition, x.graph, p);
  assert.equal(r.status, "success");
  if (r.status === "success")
    assert.equal(canonicalSerialize(r.plan), canonicalSerialize(x.plan));
  assert.equal(
    before,
    canonicalSerialize({
      snapshot: x.context.recipe.inputSnapshot,
      c: x.composition,
      g: x.graph,
      p: x.placement,
    }),
  );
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
      (await generateCorridors(x.context, x.composition, x.graph, x.placement))
        .status,
      "success",
    );
  } finally {
    Date.now = now;
    crypto.randomUUID = uuid;
  }
  const a = await generateCorridors(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      { attemptIndex: 7 },
    ),
    b = await generateCorridors(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      { attemptIndex: 7 },
    );
  assert.deepEqual(a, b);
});
test("invalid upstream input, shared budgets, cancellation and attempt caps return no partial corridors", async () => {
  const x = await corridorFixture(),
    bad = structuredClone(x.placement);
  bad.rooms[0].cells.pop();
  const invalid = await generateCorridors(
    x.context,
    x.composition,
    x.graph,
    bad,
  );
  assert.equal(invalid.status, "invalid-input");
  assert.equal(invalid.metrics.pathSearches, 0);
  const budget = createGenerationWorkBudget(50);
  budget.consume(5);
  const r = await generateCorridors(
    x.context,
    x.composition,
    x.graph,
    x.placement,
    { budget },
  );
  assert.equal(r.status, "budget-exceeded");
  assert.equal(budget.used, r.metrics.workUnits + 5);
  assert.ok(!("plan" in r));
  assert.equal(
    (
      await generateCorridors(x.context, x.composition, x.graph, x.placement, {
        signal: { aborted: true },
      })
    ).status,
    "cancelled",
  );
  let checks = 0;
  const interrupted = await generateCorridors(
    x.context,
    x.composition,
    x.graph,
    x.placement,
    {
      signal: {
        get aborted() {
          return ++checks > 3000;
        },
      },
    },
  );
  assert.equal(interrupted.status, "cancelled");
  assert.ok(!("plan" in interrupted));
  assert.equal(
    (
      await generateCorridors(x.context, x.composition, x.graph, x.placement, {
        attemptIndex: -1,
      })
    ).status,
    "invalid-input",
  );
  assert.equal(
    (await generateCorridors({} as never, x.composition, x.graph, x.placement))
      .status,
    "invalid-input",
  );
  // Separate Context is necessary because limits belong to the fingerprint.
  const cap = await fixedRoutingFixture(
    5,
    5,
    [
      { piece: singleCellPiece("a", ["south"]), x: 3, y: 0 },
      { piece: singleCellPiece("b", ["south", "east"]), x: 0, y: 0 },
      { piece: singleCellPiece("c", ["west", "east"]), x: 1, y: 0 },
      { piece: singleCellPiece("d", ["east"]), x: 1, y: 1 },
    ],
    [
      [0, 1, "corridor"],
      [1, 2, "corridor"],
      [2, 3, "corridor"],
    ],
    (p) => {
      p.limits.maxRoutingAttempts = 1;
      p.routing.allowCorridorMerging = false;
      p.routing.maxCorridorLengthCells = 7;
    },
  );
  const attempt = await generateCorridors(
    cap.context,
    cap.composition,
    cap.graph,
    cap.placement,
  );
  assert.equal(attempt.status, "search-exhausted");
  assert.equal(attempt.metrics.pathSearches, 1);
  assert.ok(!("plan" in attempt));
});

test("secret paths never share cells or alter the normal masks when removed", async () => {
  const x = await corridorFixture((p) => {
      p.topology.additionalConnectionCount = { min: 2, max: 2 };
      p.topology.connectionTypeWeights = { corridor: 1, door: 1, secret: 100 };
    }, "secret-4"),
    r = await generateCorridors(x.context, x.composition, x.graph, x.placement);
  assert.equal(r.status, "success", JSON.stringify(r));
  if (r.status !== "success") throw Error();
  assert.equal(r.plan.statistics.secretConnectionCount, 2);
  assert.ok(
    r.plan.network.cells
      .filter((c) => c.layer === "secret")
      .every((c) => c.sourceConnectionIds.length === 1),
  );
  const allCoordinates = new Set(
    r.plan.network.cells.map((c) => `${c.x},${c.y}`),
  );
  assert.equal(allCoordinates.size, r.plan.network.cells.length);
  const { rebuildCorridorNetwork } = await import(
      "../src/model/generation/corridors/network"
    ),
    run = new RoutingRun(x.context),
    model = await prepareCorridorModel(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      run,
    ),
    state = new CorridorSearchState(model, run);
  for (const edge of r.plan.connections)
    assert.equal(state.register(edge), undefined);
  const normal = r.plan.connections.filter((e) => e.type !== "secret"),
    rebuilt = rebuildCorridorNetwork(model, normal, run);
  assert.deepEqual(
    rebuilt.cells,
    r.plan.network.cells.filter((c) => c.layer === "normal"),
  );
  assert.deepEqual(
    rebuilt.openings,
    r.plan.network.openings.filter((c) => c.layer === "normal"),
  );
  for (const e of r.plan.connections.filter((e) => e.type === "secret"))
    state.release(e.edgeKey);
  assert.equal(state.occupancy.size, rebuilt.cells.length);
  assert.equal(
    (
      await validateCorridorPlan(
        x.context,
        x.composition,
        x.graph,
        x.placement,
        r.plan,
      )
    ).valid,
    true,
  );
});
test("root total-cell lower bounds are safe, and merging can satisfy a limit that disjoint routing cannot", async () => {
  const low = await fixedRoutingFixture(
    5,
    1,
    [
      { piece: singleCellPiece("a", ["east"]), x: 0, y: 0 },
      { piece: singleCellPiece("b", ["west"]), x: 4, y: 0 },
    ],
    [[0, 1, "corridor"]],
    (p) => {
      p.routing.maxTotalCorridorCells = 2;
    },
  );
  const impossible = await generateCorridors(
    low.context,
    low.composition,
    low.graph,
    low.placement,
  );
  assert.equal(impossible.status, "proven-impossible");
  assert.equal(impossible.metrics.pathSearches, 0);
  const shared = await greedyRoutingFixture(true, "greedy-0", (p) => {
      p.routing.maxTotalCorridorCells = 7;
    }),
    r = await generateCorridors(
      shared.context,
      shared.composition,
      shared.graph,
      shared.placement,
    );
  assert.equal(r.status, "success", JSON.stringify(r));
  if (r.status === "success") {
    assert.equal(r.plan.statistics.uniqueCorridorCellCount, 7);
    assert.equal(r.plan.statistics.totalPathCellCount, 8);
  }
  const disjoint = await greedyRoutingFixture(false, "greedy-0", (p) => {
      p.routing.maxTotalCorridorCells = 7;
      p.limits.maxRoutingAttempts = 100;
    }),
    failed = await generateCorridors(
      disjoint.context,
      disjoint.composition,
      disjoint.graph,
      disjoint.placement,
    );
  assert.ok(
    ["search-exhausted", "budget-exceeded"].includes(failed.status),
    JSON.stringify(failed),
  );
  assert.ok(!("plan" in failed));
});

test("routing may reassign the Placement reference pairs and restores all occupancy on backtrack", async () => {
  const x = await corridorFixture(undefined, "reassign-0"),
    r = await generateCorridors(x.context, x.composition, x.graph, x.placement);
  assert.equal(r.status, "success", JSON.stringify(r));
  if (r.status !== "success") throw Error();
  assert.ok(r.metrics.connectorReassignments > 0);
  assert.ok(r.metrics.releasedRouteCount > 0);
  assert.equal(
    (
      await validateCorridorPlan(
        x.context,
        x.composition,
        x.graph,
        x.placement,
        r.plan,
      )
    ).valid,
    true,
  );
});

test("200-room feasible layout routes every edge within the existing 512×512 upper bound", async () => {
  const piece = singleCellPiece("upper-line", ["east", "west"]),
    x = await fixedRoutingFixture(
      512,
      512,
      Array.from({ length: 200 }, (_, i) => ({ piece, x: 2 * i, y: 1 })),
      Array.from(
        { length: 199 },
        (_, i) => [i, i + 1, "corridor"] as [number, number, "corridor"],
      ),
      (p) => {
        p.limits.maxTotalWorkUnits = 10000000;
      },
      "upper-fixed",
    );
  const r = await generateCorridors(
    x.context,
    x.composition,
    x.graph,
    x.placement,
  );
  assert.equal(r.status, "success", JSON.stringify(r));
  if (r.status === "success") {
    assert.equal(r.plan.connections.length, 199);
    assert.equal(r.plan.statistics.uniqueCorridorCellCount, 199);
    assert.equal(r.plan.statistics.normalPhysicallyConnected, true);
    assert.equal(
      (
        await validateCorridorPlan(
          x.context,
          x.composition,
          x.graph,
          x.placement,
          r.plan,
        )
      ).valid,
      true,
    );
  }
});
test("GM SVG reuses Placement layers, escapes names and draws the generated masks and selected ports", async () => {
  const { renderCorridorDebugSvg } = await import(
      "../src/model/generation/corridors"
    ),
    x = await corridorFixture((p, i) => {
      p.topology.additionalConnectionCount = { min: 0, max: 0 };
      p.topology.connectionTypeWeights = { corridor: 1, door: 0, secret: 0 };
      i.roomThemes.forEach((t) => (t.name = '<script>"&name'));
    }),
    r = await generateCorridors(x.context, x.composition, x.graph, x.placement);
  assert.equal(r.status, "success");
  if (r.status !== "success") throw Error();
  const svg = renderCorridorDebugSvg(x.context, x.placement, r.plan, {
    view: "occupied",
    logicalEdges: true,
    physicalAdjacency: true,
  });
  assert.match(svg, /<svg/);
  assert.match(svg, /生成済み通路/);
  assert.match(svg, /&lt;script&gt;/);
  assert.ok(!svg.includes("<script>"));
  assert.match(svg, /GM edge list/);
  assert.match(svg, /mask=/);
  assert.ok(
    renderCorridorDebugSvg(x.context, x.placement, r.plan, {
      view: "occupied",
      connectors: false,
      labels: false,
      logicalEdges: false,
      normal: false,
    }).length < svg.length,
  );
});

test("finite path failure bounds full retries and safe-integer overflow without claiming impossibility", async () => {
  const wall = {
    id: "wall-l",
    name: "L",
    shape: "custom" as const,
    cells: [
      { x: 0, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: 2 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
    ],
    connectors: [
      {
        id: "south",
        direction: "south" as const,
        position: { x: 2, y: 0 },
        width: 1,
        kind: "door" as const,
      },
    ],
  };
  const x = await fixedRoutingFixture(
    5,
    5,
    [
      { piece: singleCellPiece("a", ["east"]), x: 0, y: 2 },
      { piece: wall, x: 2, y: 1 },
    ],
    [[0, 1, "corridor"]],
    (p) => {
      p.routing.maxCorridorLengthCells = 5;
    },
  );
  const r = await generateCorridors(
    x.context,
    x.composition,
    x.graph,
    x.placement,
  );
  assert.equal(r.status, "search-exhausted");
  assert.equal(r.metrics.attempts, 6);
  assert.equal(r.metrics.pathSearches, 6);
  assert.ok(!("plan" in r));
  const last = await generateCorridors(
    x.context,
    x.composition,
    x.graph,
    x.placement,
    { attemptIndex: Number.MAX_SAFE_INTEGER },
  );
  assert.equal(last.status, "search-exhausted");
  assert.equal(last.metrics.attempts, 1);
  assert.equal(last.metrics.pathSearches, 1);
});

test("network reconstruction derives masks from routes and rejects corrupted live occupancy independently of cached contributions", async () => {
  const x = await generated(),
    run = new RoutingRun(x.context),
    model = await prepareCorridorModel(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      run,
    ),
    state = new CorridorSearchState(model, run);
  for (const r of x.plan.connections)
    assert.equal(state.register(r), undefined);
  const { rebuildCorridorNetwork } = await import(
      "../src/model/generation/corridors/network"
    ),
    { finalizeCorridors } = await import(
      "../src/model/generation/corridors/plan"
    );
  state.contributions.values().next().value![0].connections ^= 1;
  assert.deepEqual(
    rebuildCorridorNetwork(model, [...state.routes.values()], run),
    x.plan.network,
  );
  const result = finalizeCorridors(state, x.plan.execution.routingAttemptIndex);
  assert.ok(!("code" in result));
  assert.equal(canonicalSerialize(result), canonicalSerialize(x.plan));
  const cell = x.plan.network.cells.find((c) => c.type === "corridor")!;
  assert.ok(cell);
  assert.equal(
    state.occupancy.register("foreign", "corridor", [cell]),
    undefined,
  );
  const corrupted = finalizeCorridors(
    state,
    x.plan.execution.routingAttemptIndex,
  );
  assert.ok("code" in corrupted);
  if ("code" in corrupted)
    assert.equal(corrupted.code, "ROUTING_DIRECTION_MASK_INVALID");
  state.occupancy.release("foreign");
});
