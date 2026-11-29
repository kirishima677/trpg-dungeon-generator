import { test } from "node:test";
import assert from "node:assert/strict";
import {
  compositionContext,
  compositionPiece,
  type CompositionFixtureChange,
} from "./fixtures/compositionFixture";
import { generateRoomComposition } from "../src/model/generation/composition";
import {
  generateDungeonGraph,
  validateDungeonGraphPlan,
  analyzeGraph,
  buildAdjacency,
  connectedComponents,
  shortestLogicalDistances,
  graphCuts,
  graphEdgeKey,
  canAssignConnectors,
  filterMatchingPieces,
  exportDungeonGraphDot,
  renderDungeonGraphSvg,
} from "../src/model/generation/graph";
import type {
  DungeonGraphPlan,
  GeneratedConnectionType,
} from "../src/model/generation/graph";
import { GraphRun } from "../src/model/generation/graph/runtime";
import { prepareGraphInput } from "../src/model/generation/graph/input";
import { buildGraphModel } from "../src/model/generation/graph/model";
import { GraphState, isGraphChange } from "../src/model/generation/graph/state";
import { createGenerationWorkBudget } from "../src/model/generation/workBudget";
import { canonicalSerialize } from "../src/model/generation/canonical";

async function setup(change?: CompositionFixtureChange, seed = "graph-test") {
  const context = await compositionContext((p, i) => {
    p.topology.additionalConnectionCount = { min: 0, max: 0 };
    change?.(p, i);
  }, seed);
  const comp = await generateRoomComposition(context);
  assert.equal(comp.status, "success", JSON.stringify(comp));
  if (comp.status !== "success") throw new Error(comp.status);
  return { context, composition: comp.plan };
}
async function generated(change?: CompositionFixtureChange, seed?: string) {
  const fixture = await setup(change, seed);
  const result = await generateDungeonGraph(
    fixture.context,
    fixture.composition,
  );
  assert.equal(result.status, "success", JSON.stringify(result));
  if (result.status !== "success") throw new Error(result.status);
  return { ...fixture, result, plan: result.plan };
}
const e = (a: string, b: string, type = "corridor") => ({
  sourceRoomKey: a,
  targetRoomKey: b,
  type,
});
test("graph utilities: paths, stars, cycles, cuts and logical distances", () => {
  const path = [e("a", "b"), e("b", "c"), e("c", "d")],
    keys = ["a", "b", "c", "d"];
  const stats = analyzeGraph(keys, path);
  assert.equal(stats.diameter, 3);
  assert.equal(stats.independentCycleCount, 0);
  assert.equal(stats.bridgeCount, 3);
  assert.equal(stats.articulationPointCount, 2);
  assert.equal(stats.leafCount, 2);
  assert.equal(
    shortestLogicalDistances(buildAdjacency(keys, path), "a").get("d"),
    3,
  );
  const star = analyzeGraph(keys, [e("a", "b"), e("a", "c"), e("a", "d")]);
  assert.equal(star.diameter, 2);
  assert.equal(star.branchingVertexCount, 1);
  assert.equal(star.articulationPointCount, 1);
  const cycle = analyzeGraph(keys, [...path, e("d", "a")]);
  assert.equal(cycle.independentCycleCount, 1);
  assert.equal(cycle.bridgeCount, 0);
  assert.equal(cycle.articulationPointCount, 0);
  const secret = analyzeGraph(keys, [
    e("a", "b"),
    e("b", "c", "secret"),
    e("c", "d"),
  ]);
  assert.equal(secret.connectedComponentCount, 1);
  assert.equal(secret.normalConnectedComponentCount, 2);
  assert.equal(secret.distanceStatus, "disconnected");
  assert.equal(secret.diameter, undefined);
  assert.deepEqual(graphCuts(buildAdjacency(["a"], [])), {
    bridges: [],
    articulationPoints: [],
  });
  assert.equal(analyzeGraph(["a"], []).diameter, 0);
  assert.equal(connectedComponents(buildAdjacency(keys, [])).length, 4);
  assert.throws(() => buildAdjacency(keys, [e("a", "a")]));
  assert.throws(() =>
    buildAdjacency(keys, [e("a", "b"), e("b", "a", "secret")]),
  );
  assert.throws(() => buildAdjacency(keys, [e("a", "z")]));
  assert.equal(graphEdgeKey("a|b", "c"), graphEdgeKey("c", "a|b"));
  assert.notEqual(graphEdgeKey("a|b", "c"), graphEdgeKey("a", "b|c"));
  assert.equal(
    analyzeGraph(
      Array.from({ length: 51 }, (_, i) => String(i)),
      [],
    ).diameter,
    undefined,
  );
});
test("connector matching: augmenting paths and Hall failure, no union across variants", async () => {
  const c = (id: string, connectionTypes: GeneratedConnectionType[]) => ({
    id,
    connectionTypes,
  });
  assert.equal(
    canAssignConnectors(
      ["corridor", "door"],
      [c("flex", ["corridor", "door"]), c("corridor", ["corridor"])],
    ),
    true,
  );
  assert.equal(
    canAssignConnectors(
      ["corridor", "door", "secret"],
      [
        c("one", ["corridor", "door"]),
        c("two", ["secret"]),
        c("three", ["secret"]),
      ],
    ),
    false,
  );
  assert.equal(
    canAssignConnectors(
      ["door", "door"],
      [c("same", ["door"]), c("same", ["door"])],
    ),
    false,
  );
  const { composition } = await setup();
  const piece = structuredClone(composition.rooms[0].pieceCandidates[0]);
  piece.variants = piece.variants.slice(0, 2);
  piece.variants[0].connectors.forEach((c) => (c.connectionTypes = ["door"]));
  piece.variants[1].connectors.forEach((c) => (c.connectionTypes = ["secret"]));
  assert.deepEqual(filterMatchingPieces([piece], ["door", "secret"]), []);
  assert.equal(filterMatchingPieces([piece], ["door"]).length, 1);
});
test("single vertex is valid without connection types, two vertices need one normal edge", async () => {
  const single = await generated((p) => {
    p.scale.roomCount = { min: 1, max: 1 };
    p.topology.connectionTypeWeights = { corridor: 0, door: 0, secret: 0 };
  });
  assert.equal(single.plan.edges.length, 0);
  assert.equal(single.result.metrics.randomWords, 0);
  const two = await generated((p) => {
    p.scale.roomCount = { min: 2, max: 2 };
    p.topology.connectionTypeWeights = { corridor: 0, door: 1, secret: 0 };
  });
  assert.equal(two.plan.edges.length, 1);
  assert.equal(two.plan.edges[0].type, "door");
  assert.equal(two.plan.statistics.normalConnectedComponentCount, 1);
});
test("required adjacency is per source; forbiddance symmetric; mutual demands share edges", async () => {
  const fixture = await generated((p) => {
    p.scale.roomCount = { min: 4, max: 4 };
    p.roomComposition.roomThemeRules = [
      { id: "a-count", roomThemeId: "a", minCount: 2, maxCount: 2, weight: 0 },
      { id: "b-count", roomThemeId: "b", minCount: 2, maxCount: 2, weight: 0 },
    ];
    p.roomComposition.defaultRoomThemeWeight = 0;
    p.roomComposition.adjacencyRules = [
      {
        id: "ab",
        sourceRoomThemeId: "a",
        targetRoomThemeId: "b",
        relation: "required",
      },
      {
        id: "ba",
        sourceRoomThemeId: "b",
        targetRoomThemeId: "a",
        relation: "required",
      },
      {
        id: "aa",
        sourceRoomThemeId: "a",
        targetRoomThemeId: "a",
        relation: "forbidden",
      },
    ];
  });
  assert.equal(fixture.plan.constraintEvaluation.requiredDemands.length, 4);
  for (const d of fixture.plan.constraintEvaluation.requiredDemands)
    assert.ok(d.satisfiedByEdgeKeys.length > 0);
  const themes = new Map(
    fixture.plan.vertices.map((v) => [v.roomKey, v.roomThemeId]),
  );
  assert.ok(
    fixture.plan.edges.every(
      (e) =>
        !(
          themes.get(e.sourceRoomKey) === "a" &&
          themes.get(e.targetRoomKey) === "a"
        ),
    ),
  );
  assert.ok(
    fixture.plan.edges.some((e) => e.satisfiedAdjacencyRuleIds.length === 2),
  );
  const same = await generated((p) => {
    p.roomComposition.roomThemeRules = [
      { id: "a", roomThemeId: "a", minCount: 3, maxCount: 3, weight: 0 },
    ];
    p.roomComposition.defaultRoomThemeWeight = 0;
    p.roomComposition.adjacencyRules = [
      {
        id: "same",
        sourceRoomThemeId: "a",
        targetRoomThemeId: "a",
        relation: "required",
      },
    ];
  });
  assert.equal(same.plan.constraintEvaluation.requiredDemands.length, 3);
  assert.ok(same.plan.edges.every((e) => e.sourceRoomKey !== e.targetRoomKey));
});
test("required cycles count toward K; secrets never substitute for the normal backbone", async () => {
  const x = await generated((p) => {
    p.topology.additionalConnectionCount = { min: 1, max: 1 };
    p.roomComposition.roomThemeRules = ["a", "b", "c"].map((id) => ({
      id,
      roomThemeId: id,
      minCount: 1,
      maxCount: 1,
      weight: 0,
    }));
    p.roomComposition.defaultRoomThemeWeight = 0;
    p.roomComposition.adjacencyRules = [
      ["a", "b"],
      ["b", "c"],
      ["c", "a"],
    ].map(([sourceRoomThemeId, targetRoomThemeId], i) => ({
      id: `r${i}`,
      sourceRoomThemeId,
      targetRoomThemeId,
      relation: "required",
    }));
  });
  assert.equal(x.plan.edges.length, 3);
  assert.equal(x.plan.statistics.independentCycleCount, 1);
  let secrets = 0;
  for (let seed = 0; seed < 12; seed++) {
    const x = await generated((p) => {
      p.scale.roomCount = { min: 5, max: 5 };
      p.topology.additionalConnectionCount = { min: 2, max: 2 };
      p.topology.connectionTypeWeights = { corridor: 1, door: 1, secret: 1000 };
    }, `secret-${seed}`);
    secrets += x.plan.statistics.secretEdgeCount;
    assert.equal(x.plan.statistics.normalConnectedComponentCount, 1);
    assert.equal(x.plan.edges.length, 6);
    assert.equal(x.plan.constraintEvaluation.additionalConnectionCount, 2);
  }
  assert.ok(secrets > 0);
});
test("state undo restores components, typed requirements, candidate pools, demand counts and area", async () => {
  const x = await setup((p, i) => {
    i.pieces = [
      compositionPiece("small", 1, 1, 1),
      compositionPiece("large", 3, 3, 4),
    ];
    p.roomComposition.roomThemeRules = [
      { id: "a", roomThemeId: "a", minCount: 3, maxCount: 3, weight: 0 },
    ];
    p.roomComposition.defaultRoomThemeWeight = 0;
    p.roomComposition.adjacencyRules = [
      {
        id: "same",
        sourceRoomThemeId: "a",
        targetRoomThemeId: "a",
        relation: "required",
      },
    ];
  });
  const run = new GraphRun(x.context),
    input = await prepareGraphInput(x.context, x.composition, run),
    model = buildGraphModel(x.context, input.composition, input.identity, run),
    state = new GraphState(model, 3, run);
  const capture = () =>
    canonicalSerialize({
      pools: state.pools,
      counts: state.counts,
      demands: state.demandCounts,
      area: state.minimumArea,
      components: state.components(),
      edges: state.edges,
    });
  const initial = capture(),
    first = state.add(model.potentials[0], "corridor", "required-adjacency");
  assert.ok(isGraphChange(first));
  if (!isGraphChange(first)) throw Error();
  const afterFirst = capture(),
    second = state.add(model.potentials[1], "door", "required-adjacency");
  assert.ok(isGraphChange(second));
  if (!isGraphChange(second)) throw Error();
  assert.ok(state.pools[0].every((p) => p.pieceId !== "small"));
  assert.ok(state.minimumArea > 3);
  state.undo(second);
  assert.equal(capture(), afterFirst);
  state.undo(first);
  assert.equal(capture(), initial);
});
test("independent validator rejects forged structure, metadata, candidates and aggregates without randomness", async () => {
  const x = await generated((p) => {
    p.topology.additionalConnectionCount = { min: 1, max: 1 };
  });
  const changes: ((p: DungeonGraphPlan) => void)[] = [
    (p) => (p.schemaVersion = "bad" as never),
    (p) => (p.graphVersion = "bad" as never),
    (p) => (p.compositionIdentity = "0".repeat(64)),
    (p) => (p.inputFingerprint.value = "bad"),
    (p) => (p.execution.seed = "other"),
    (p) => (p.execution.graphAttemptIndex = -1),
    (p) => p.execution.compositionAttemptIndex++,
    (p) => p.vertices.pop(),
    (p) => p.vertices.push(p.vertices[0]),
    (p) => p.vertices[0].degree++,
    (p) => p.vertices[0].normalDegree++,
    (p) => (p.vertices[0].eligiblePieceCandidates = []),
    (p) =>
      p.vertices[0].eligiblePieceCandidates[0].variants[0].connectors.pop(),
    (p) => (p.edges[0].targetRoomKey = p.edges[0].sourceRoomKey),
    (p) => p.edges.push(p.edges[0]),
    (p) => (p.edges[0].type = "secret"),
    (p) => (p.edges[0].reason = "additional-connection"),
    (p) => (p.edges[0].generationIndex = 99),
    (p) => (p.edges[0].satisfiedAdjacencyRuleIds = ["fake"]),
    (p) => p.statistics.edgeCount++,
    (p) => (p.statistics.diameter = 100),
    (p) => p.constraintEvaluation.minimumOccupiedCells++,
    (p) => (p.constraintEvaluation.normalConnected = false as never),
    (p) => p.topology.score++,
  ];
  for (const mutate of changes) {
    const plan = structuredClone(x.plan);
    mutate(plan);
    const v = await validateDungeonGraphPlan(x.context, x.composition, plan);
    assert.equal(v.valid, false, mutate.toString());
    assert.equal(v.metrics.randomWords, 0);
  }
  const shuffled = structuredClone(x.plan);
  shuffled.vertices.reverse();
  shuffled.edges.reverse();
  for (const v of shuffled.vertices) {
    v.eligiblePieceCandidates.reverse();
    v.neighborRoomKeys.reverse();
    v.normalNeighborRoomKeys.reverse();
  }
  assert.equal(
    (await validateDungeonGraphPlan(x.context, x.composition, shuffled)).valid,
    true,
  );
  assert.equal(
    (await validateDungeonGraphPlan(x.context, x.composition, x.plan)).valid,
    true,
  );
});
test("replay is deterministic, immutable and isolated from unrelated streams and Composition ordering", async () => {
  const x = await generated();
  const before = canonicalSerialize(x.composition);
  const stream = await x.context.randomStreams.create(["entity-placement"]);
  for (let i = 0; i < 100; i++) stream.nextUint32();
  const shuffled = structuredClone(x.composition);
  shuffled.rooms.reverse();
  shuffled.adjacencyRequirements.reverse();
  for (const r of shuffled.rooms) {
    r.pieceCandidates.reverse();
    for (const p of r.pieceCandidates) {
      p.variants.reverse();
      for (const v of p.variants) v.connectors.reverse();
    }
  }
  const second = await generateDungeonGraph(x.context, shuffled);
  assert.equal(second.status, "success");
  if (second.status === "success")
    assert.equal(canonicalSerialize(x.plan), canonicalSerialize(second.plan));
  assert.equal(before, canonicalSerialize(x.composition));
  assert.ok(Object.isFrozen(x.plan.vertices[0]));
  const originalDate = Date.now,
    originalUuid = crypto.randomUUID;
  try {
    Date.now = () => {
      throw Error("clock");
    };
    crypto.randomUUID = () => {
      throw Error("UUID");
    };
    assert.equal(
      (await generateDungeonGraph(x.context, x.composition)).status,
      "success",
    );
  } finally {
    Date.now = originalDate;
    crypto.randomUUID = originalUuid;
  }
  const bad = structuredClone(x.composition);
  bad.rooms[0].pieceCandidates.pop();
  assert.equal(
    (await generateDungeonGraph(x.context, bad)).status,
    "invalid-input",
  );
});
test("budget, cancellation and invalid options return no partial plan", async () => {
  const x = await setup();
  const budget = createGenerationWorkBudget(12);
  budget.consume(2);
  const result = await generateDungeonGraph(x.context, x.composition, {
    budget,
  });
  assert.equal(result.status, "budget-exceeded");
  assert.equal(budget.used, result.metrics.workUnits + 2);
  assert.ok(!("plan" in result));
  assert.ok(budget.used <= 12);
  assert.equal(
    (
      await generateDungeonGraph(x.context, x.composition, {
        signal: { aborted: true },
      })
    ).status,
    "cancelled",
  );
  assert.equal(
    (await generateDungeonGraph(x.context, x.composition, { attemptIndex: -1 }))
      .status,
    "invalid-input",
  );
  assert.equal(
    (await generateDungeonGraph({} as never, x.composition)).status,
    "invalid-input",
  );
});
test("debug exports are escaped, GM only, and contain no placement decisions", async () => {
  const x = await generated();
  const dot = exportDungeonGraphDot(x.context, x.plan),
    svg = renderDungeonGraphSvg(x.context, x.plan);
  assert.match(dot, /graph/);
  assert.match(dot, /GM/);
  assert.match(svg, /<svg/);
  assert.match(svg, /room-0001/);
  assert.ok(!("position" in x.plan.vertices[0]));
});

test("a connected potential graph can still be impossible: failure is search-exhausted, not a false proof", async () => {
  const { bottleneckGraphFixture } = await import("./fixtures/graphFixture");
  const { buildGenerationContext } = await import(
    "../src/model/generation/context"
  );
  const { createGenerationRecipe } = await import(
    "../src/model/generation/recipe"
  );
  const c = await buildGenerationContext(
    await createGenerationRecipe(bottleneckGraphFixture(), "bottleneck"),
  );
  assert.equal(c.status, "ready");
  if (c.status !== "ready") throw Error();
  const composition = await generateRoomComposition(c.context);
  assert.equal(composition.status, "success");
  if (composition.status !== "success")
    throw Error(JSON.stringify(composition));
  const graph = await generateDungeonGraph(c.context, composition.plan);
  assert.equal(graph.status, "search-exhausted", JSON.stringify(graph));
  assert.equal(graph.metrics.attempts, 2);
  assert.ok(graph.metrics.backtrackSteps > 0);
  assert.ok(!("plan" in graph));
});
test("piece filtering rechecks occupied area and rejects atomically", async () => {
  const x = await setup((p, i) => {
    i.pieces = [
      compositionPiece("small", 1, 1, 1),
      compositionPiece("large", 3, 3, 4),
    ];
    p.scale.maxTotalOccupiedRoomCells = 10;
  });
  const run = new GraphRun(x.context),
    input = await prepareGraphInput(x.context, x.composition, run),
    model = buildGraphModel(x.context, input.composition, input.identity, run),
    state = new GraphState(model, 2, run);
  const first = state.add(model.potentials[0], "corridor", "connectivity");
  assert.ok(isGraphChange(first));
  const before = canonicalSerialize({
    counts: state.counts,
    pools: state.pools,
    area: state.minimumArea,
    edges: state.edges,
  });
  const second = state.add(model.potentials[1], "corridor", "connectivity");
  assert.ok(!isGraphChange(second));
  if (!isGraphChange(second))
    assert.equal(second.code, "GRAPH_OCCUPIED_CELL_LIMIT");
  assert.equal(
    canonicalSerialize({
      counts: state.counts,
      pools: state.pools,
      area: state.minimumArea,
      edges: state.edges,
    }),
    before,
  );
});
test("attempt indices and full Composition identity isolate graph streams", async () => {
  const x = await setup((p) => {
    p.scale.roomCount = { min: 7, max: 7 };
  });
  const a = await generateDungeonGraph(x.context, x.composition, {
      attemptIndex: 9,
    }),
    b = await generateDungeonGraph(x.context, x.composition, {
      attemptIndex: 9,
    });
  assert.deepEqual(a, b);
  assert.equal(a.status, "success");
  if (a.status === "success")
    assert.equal(a.plan.execution.graphAttemptIndex, 9);
  const comp = await generateRoomComposition(x.context, { attemptIndex: 10 });
  assert.equal(comp.status, "success");
  if (comp.status !== "success") throw Error();
  const other = await generateDungeonGraph(x.context, comp.plan);
  assert.equal(other.status, "success");
  if (a.status === "success" && other.status === "success")
    assert.notEqual(a.plan.compositionIdentity, other.plan.compositionIdentity);
});

test("successful search can backtrack earlier connectivity edges and restore a usable candidate graph", async () => {
  const { bottleneckGraphFixture } = await import("./fixtures/graphFixture");
  const { buildGenerationContext } = await import(
    "../src/model/generation/context"
  );
  const { createGenerationRecipe } = await import(
    "../src/model/generation/recipe"
  );
  let backtracks = 0;
  for (let seed = 0; seed < 24; seed++) {
    const input = bottleneckGraphFixture();
    input.roomThemes.find((t) => t.id === "c")!.pieceSelection.includePieceIds =
      ["two"];
    const c = await buildGenerationContext(
      await createGenerationRecipe(input, `recover-${seed}`),
    );
    if (c.status !== "ready") throw Error();
    const comp = await generateRoomComposition(c.context);
    if (comp.status !== "success") throw Error();
    const graph = await generateDungeonGraph(c.context, comp.plan);
    assert.equal(graph.status, "success", JSON.stringify(graph));
    backtracks += graph.metrics.backtrackSteps;
    if (graph.status === "success")
      assert.equal(
        (await validateDungeonGraphPlan(c.context, comp.plan, graph.plan))
          .valid,
        true,
      );
  }
  assert.ok(backtracks > 0);
});
test("cancellation during work and backtrack caps terminate the whole call without a partial graph", async () => {
  const x = await setup();
  let reads = 0;
  const interrupted = await generateDungeonGraph(x.context, x.composition, {
    signal: {
      get aborted() {
        return ++reads > 100;
      },
    },
  });
  assert.equal(interrupted.status, "cancelled");
  assert.ok(interrupted.metrics.workUnits > 0);
  assert.ok(!("plan" in interrupted));
  const { bottleneckGraphFixture } = await import("./fixtures/graphFixture");
  const { buildGenerationContext } = await import(
    "../src/model/generation/context"
  );
  const { createGenerationRecipe } = await import(
    "../src/model/generation/recipe"
  );
  const { settingsOf } = await import("../src/model/generation/profile");
  const input = bottleneckGraphFixture();
  input.profileSnapshot.limits.maxBacktrackSteps = 1;
  input.effectiveSettings = settingsOf(input.profileSnapshot);
  const c = await buildGenerationContext(
    await createGenerationRecipe(input, "cap"),
  );
  if (c.status !== "ready") throw Error();
  const comp = await generateRoomComposition(c.context);
  if (comp.status !== "success") throw Error();
  const graph = await generateDungeonGraph(c.context, comp.plan);
  assert.equal(graph.status, "budget-exceeded");
  assert.equal(graph.metrics.backtrackSteps, 1);
  assert.ok(graph.diagnostics.some((d) => d.code === "GRAPH_BACKTRACK_LIMIT"));
  assert.ok(!("plan" in graph));
});

test("soft adjacency never overrides hard forbiddance or normal connectivity; debug labels are escaped", async () => {
  const x = await generated((p, i) => {
    p.roomComposition.defaultRoomThemeWeight = 0;
    p.roomComposition.roomThemeRules = ["a", "b", "c"].map((id) => ({
      id,
      roomThemeId: id,
      minCount: 1,
      maxCount: 1,
      weight: 0,
    }));
    p.roomComposition.adjacencyRules = [
      {
        id: "no-ab",
        sourceRoomThemeId: "a",
        targetRoomThemeId: "b",
        relation: "forbidden",
      },
      {
        id: "like-ab",
        sourceRoomThemeId: "a",
        targetRoomThemeId: "b",
        relation: "preferred",
        preferenceWeight: 1000000,
      },
      {
        id: "avoid-ac",
        sourceRoomThemeId: "a",
        targetRoomThemeId: "c",
        relation: "discouraged",
        preferenceWeight: 1000000,
      },
    ];
    i.roomThemes.forEach((t) => (t.name = '<script>"&\\\nname'));
  });
  assert.equal(x.plan.topology.preferredEdgeCount, 0);
  assert.equal(x.plan.topology.discouragedEdgeCount, 1);
  assert.equal(x.plan.statistics.normalConnectedComponentCount, 1);
  const svg = renderDungeonGraphSvg(x.context, x.plan),
    dot = exportDungeonGraphDot(x.context, x.plan);
  assert.ok(!svg.includes("<script>"));
  assert.match(svg, /&lt;script&gt;&quot;&amp;/);
  assert.ok(dot.includes('\\"'));
  assert.ok(dot.includes("\\n"));
});
