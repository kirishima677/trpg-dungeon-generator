import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  compositionFixture,
  compositionPiece,
  sampleCompositionFixture,
} from "../tests/fixtures/compositionFixture";
import {
  greedyRoutingFixture,
  fixedRoutingFixture,
  singleCellPiece,
} from "../tests/fixtures/fixedRoutingFixture";
import { settingsOf } from "../src/model/generation/profile";
import type { GenerationInputSnapshot } from "../src/model/generation/snapshot";
import { createGenerationRecipe } from "../src/model/generation/recipe";
import { buildGenerationContext } from "../src/model/generation/context";
import { generateRoomComposition } from "../src/model/generation/composition";
import { generateDungeonGraph } from "../src/model/generation/graph";
import {
  generateRoomPlacement,
  PlacementOccupancyGrid,
} from "../src/model/generation/placement";
import {
  generateCorridors,
  validateCorridorPlan,
} from "../src/model/generation/corridors";
import type { CorridorPlan } from "../src/model/generation/corridors";
import { RoutingRun } from "../src/model/generation/corridors/runtime";
import { prepareCorridorModel } from "../src/model/generation/corridors/model";
import { CorridorSearchState } from "../src/model/generation/corridors/state";
import {
  rebuildCorridorNetwork,
  analyzePhysicalNetwork,
} from "../src/model/generation/corridors/network";
import { aStarRoute } from "../src/editor/connectors/routing/aStarRouter";
import { canonicalSerialize } from "../src/model/generation/canonical";

function sized(min: number, max: number, width: number, work: number) {
  const input = compositionFixture(),
    p = input.profileSnapshot;
  p.scale.roomCount = { min, max };
  p.scale.maxMapWidthCells = width;
  p.scale.maxMapHeightCells = width;
  p.limits.maxTotalWorkUnits = work;
  p.topology.additionalConnectionCount = { min: 1, max: 2 };
  p.topology.style = "mixed";
  p.limits.maxPlacementAttempts = 50000;
  input.pieces = [compositionPiece("ports", 2, 2, 4)];
  if (min >= 20)
    p.roomComposition.adjacencyRules = [
      {
        id: "ab",
        sourceRoomThemeId: "a",
        targetRoomThemeId: "b",
        relation: "required",
      },
      {
        id: "bc",
        sourceRoomThemeId: "b",
        targetRoomThemeId: "c",
        relation: "required",
      },
    ];
  input.effectiveSettings = settingsOf(p);
  return input;
}
const strict = sampleCompositionFixture();
strict.profileSnapshot.scale.maxMapWidthCells = 64;
strict.profileSnapshot.scale.maxMapHeightCells = 64;
strict.profileSnapshot.limits.maxTotalWorkUnits = 500000;
strict.effectiveSettings = settingsOf(strict.profileSnapshot);
async function pipeline(input: GenerationInputSnapshot, seed: string) {
  const start = performance.now(),
    ready = await buildGenerationContext(
      await createGenerationRecipe(input, seed),
    );
  if (ready.status !== "ready")
    return {
      status: ready.status,
      stage: "context",
      elapsedMs: performance.now() - start,
    };
  const context = ready.context,
    cStart = performance.now(),
    composition = await generateRoomComposition(context),
    compositionMs = performance.now() - cStart;
  if (composition.status !== "success")
    return {
      status: composition.status,
      stage: "composition",
      elapsedMs: performance.now() - start,
      metrics: composition.metrics,
    };
  const gStart = performance.now(),
    graph = await generateDungeonGraph(context, composition.plan),
    graphMs = performance.now() - gStart;
  if (graph.status !== "success")
    return {
      status: graph.status,
      stage: "graph",
      elapsedMs: performance.now() - start,
      metrics: graph.metrics,
    };
  const pStart = performance.now(),
    placement = await generateRoomPlacement(
      context,
      composition.plan,
      graph.plan,
    ),
    placementMs = performance.now() - pStart;
  if (placement.status !== "success")
    return {
      status: placement.status,
      stage: "placement",
      elapsedMs: performance.now() - start,
      metrics: placement.metrics,
    };
  return {
    status: "ready" as const,
    stage: "routing",
    context,
    composition: composition.plan,
    graph: graph.plan,
    placement: placement.plan,
    elapsedMs: performance.now() - start,
    compositionMs,
    graphMs,
    placementMs,
  };
}
const results = [];
for (const [name, input] of [
  ["small", sized(5, 10, 64, 100000)],
  ["medium", sized(20, 40, 128, 1000000)],
  ["medium-default-budget", sized(20, 40, 128, 100000)],
  ["large", sized(80, 100, 256, 5000000)],
  ["upper-limit", sized(200, 200, 512, 10000000)],
  ["high-density", sized(8, 8, 10, 1000000)],
  ["nonrectangular", strict],
] as const) {
  const start = performance.now(),
    p = await pipeline(input, "placement-performance");
  if (p.status !== "ready" || !("context" in p)) {
    results.push({
      name,
      upstreamStatus: p.status,
      roomRange: input.profileSnapshot.scale.roomCount,
      stage: p.stage,
      upstreamElapsedMs: p.elapsedMs,
      metrics: p.metrics,
    });
    continue;
  }
  const trials = [];
  let firstSuccess: CorridorPlan | undefined,
    firstPipelineMs: number | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const before = process.memoryUsage().heapUsed,
      s = performance.now(),
      r = await generateCorridors(
        p.context,
        p.composition,
        p.graph,
        p.placement,
        { attemptIndex: attempt },
      ),
      generationMs = performance.now() - s;
    if (!attempt) firstPipelineMs = performance.now() - start;
    let validationMs: number | null = null,
      bytes = 0,
      statistics = null;
    if (r.status === "success") {
      if (!firstSuccess) firstSuccess = r.plan;
      const s = performance.now(),
        v = await validateCorridorPlan(
          p.context,
          p.composition,
          p.graph,
          p.placement,
          r.plan,
        );
      validationMs = performance.now() - s;
      assert.equal(v.valid, true, JSON.stringify(v));
      bytes = Buffer.byteLength(canonicalSerialize(r.plan));
      statistics = r.plan.statistics;
    } else assert.notEqual(r.status, "invalid-input", JSON.stringify(r));
    trials.push({
      status: r.status,
      generationMs,
      validationMs,
      heapDeltaBytes: process.memoryUsage().heapUsed - before,
      processPeakRssKiB: process.resourceUsage().maxRSS,
      planBytes: bytes,
      statistics,
      metrics: r.metrics,
    });
  }
  let measurements: Record<string, number> | null = null;
  if (firstSuccess) {
    const run = new RoutingRun(p.context),
      s = performance.now(),
      model = await prepareCorridorModel(
        p.context,
        p.composition,
        p.graph,
        p.placement,
        run,
      ),
      modelPreparationMs = performance.now() - s;
    const occStart = performance.now(),
      grid = new PlacementOccupancyGrid(model.placement.mapBounds);
    for (const room of model.rooms) grid.occupy(room.roomKey, room.cells);
    const roomOccupancyMs = performance.now() - occStart,
      state = new CorridorSearchState(model, run),
      mStart = performance.now();
    state.remainingChoices();
    const remainingDomainAndMatchingMs = performance.now() - mStart;
    let aStarMs = 0,
      priorityQueueMs = 0,
      queueStart = 0,
      priorityQueueEvents = 0;
    const edge = model.edges.find((e) => e.candidates.some((c) => !c.direct));
    if (edge) {
      const pair = edge.candidates.find((c) => !c.direct)!,
        s = performance.now();
      aStarRoute(
        pair.source.outside,
        pair.target.outside,
        {
          bounds: model.roomObstacles.bounds,
          size: grid.size,
          isOccupied: (p) => grid.isOccupied(p),
          intersectsSegment: model.roomObstacles.intersectsSegment.bind(
            model.roomObstacles,
          ),
        },
        {
          bounds: {
            minX: 0,
            minY: 0,
            maxX: model.placement.mapBounds.width - 1,
            maxY: model.placement.mapBounds.height - 1,
          },
          maxPathCells:
            model.context.settings.routing.maxCorridorLengthCells ?? 4096,
          onQueueSpan: (phase) => {
            if (phase === "start") {
              queueStart = performance.now();
              priorityQueueEvents++;
            } else priorityQueueMs += performance.now() - queueStart;
          },
        },
      );
      aStarMs = performance.now() - s;
    }
    for (const r of firstSuccess.connections)
      assert.equal(state.register(r), undefined);
    const nStart = performance.now(),
      network = rebuildCorridorNetwork(model, firstSuccess.connections, run),
      networkBuildMs = performance.now() - nStart,
      fStart = performance.now();
    analyzePhysicalNetwork(model, firstSuccess.connections, network, run);
    const physicalFloodAndAdjacencyMs = performance.now() - fStart,
      releaseStart = performance.now();
    if (firstSuccess.connections.length)
      state.release(firstSuccess.connections.at(-1)!.edgeKey);
    const singleReleaseMs = performance.now() - releaseStart;
    measurements = {
      modelPreparationMs,
      roomOccupancyMs,
      remainingDomainAndMatchingMs,
      aStarMs,
      priorityQueueMs,
      priorityQueueEvents,
      networkBuildMs,
      physicalFloodAndAdjacencyMs,
      singleReleaseMs,
    };
  }
  results.push({
    name,
    roomCount: p.placement.rooms.length,
    mapWidth: p.placement.mapBounds.width,
    workLimit: p.context.settings.limits.maxTotalWorkUnits,
    pathSearchLimit: p.context.settings.limits.maxRoutingAttempts,
    upstream: {
      compositionMs: p.compositionMs,
      graphMs: p.graphMs,
      placementMs: p.placementMs,
      totalPreparationMs: p.elapsedMs,
    },
    firstPipelineMs,
    measurements,
    measurementScope:
      "separate root-state microbenchmarks from the first successful Plan; not summed phase timings",
    successRate: trials.filter((t) => t.status === "success").length / 3,
    budgetLimitRate:
      trials.filter((t) => t.status === "budget-exceeded").length / 3,
    trials,
  });
}
// A separately pinned feasible upper-bound layout complements the difficult generated cases.
const linePiece = singleCellPiece("upper-line", ["east", "west"]);
const upperFixed = await fixedRoutingFixture(
  512,
  512,
  Array.from({ length: 200 }, (_, i) => ({ piece: linePiece, x: 2 * i, y: 1 })),
  Array.from(
    { length: 199 },
    (_, i) => [i, i + 1, "corridor"] as [number, number, "corridor"],
  ),
  (p) => {
    p.limits.maxTotalWorkUnits = 10000000;
  },
  "upper-fixed",
);
const upperFixedTrials = [];
for (let attempt = 0; attempt < 3; attempt++) {
  const start = performance.now(),
    r = await generateCorridors(
      upperFixed.context,
      upperFixed.composition,
      upperFixed.graph,
      upperFixed.placement,
      { attemptIndex: attempt },
    ),
    generationMs = performance.now() - start;
  assert.equal(r.status, "success", JSON.stringify(r));
  if (r.status !== "success") throw Error();
  const vStart = performance.now(),
    v = await validateCorridorPlan(
      upperFixed.context,
      upperFixed.composition,
      upperFixed.graph,
      upperFixed.placement,
      r.plan,
    ),
    validationMs = performance.now() - vStart;
  assert.equal(v.valid, true);
  upperFixedTrials.push({
    status: r.status,
    generationMs,
    validationMs,
    planBytes: Buffer.byteLength(canonicalSerialize(r.plan)),
    processPeakRssKiB: process.resourceUsage().maxRSS,
    statistics: r.plan.statistics,
    metrics: r.metrics,
  });
}
results.push({
  name: "upper-fixed-feasible",
  roomCount: 200,
  mapWidth: 512,
  workLimit: 10000000,
  source:
    "pinned 200-room line with 199 one-cell routes, all upstream Plans independently validated",
  successRate: 1,
  budgetLimitRate: 0,
  trials: upperFixedTrials,
});
const corpus = {
  seeds: 100,
  compositionSuccess: 0,
  graphSuccess: 0,
  placementSuccess: 0,
  routingReached: 0,
  routingSuccess: 0,
  failures: {} as Record<string, number>,
  aStarExpandedNodes: 0,
  connectorReassignments: 0,
  backtracks: 0,
  budgetLimits: 0,
};
for (let seed = 0; seed < 100; seed++) {
  const p = await pipeline(strict, `placement-corpus-${seed}`);
  if (p.stage !== "composition" && p.stage !== "context")
    corpus.compositionSuccess++;
  if (p.stage === "placement" || p.stage === "routing") corpus.graphSuccess++;
  if (p.status !== "ready" || !("context" in p)) {
    corpus.failures[`${p.stage}:${p.status}`] =
      (corpus.failures[`${p.stage}:${p.status}`] ?? 0) + 1;
    continue;
  }
  corpus.placementSuccess++;
  corpus.routingReached++;
  const r = await generateCorridors(
    p.context,
    p.composition,
    p.graph,
    p.placement,
  );
  corpus.aStarExpandedNodes += r.metrics.aStarExpandedNodes;
  corpus.connectorReassignments += r.metrics.connectorReassignments;
  corpus.backtracks += r.metrics.backtrackSteps;
  if (r.status === "success") {
    corpus.routingSuccess++;
    assert.equal(
      (
        await validateCorridorPlan(
          p.context,
          p.composition,
          p.graph,
          p.placement,
          r.plan,
        )
      ).valid,
      true,
    );
  } else {
    corpus.failures[`routing:${r.status}`] =
      (corpus.failures[`routing:${r.status}`] ?? 0) + 1;
    if (r.status === "budget-exceeded") corpus.budgetLimits++;
  }
}
const preferences = [];
for (const preference of ["compact", "balanced", "spread-out"] as const) {
  const row = {
    preference,
    seeds: 24,
    placementReached: 0,
    routingReached: 0,
    routingSuccess: 0,
    failures: {} as Record<string, number>,
    totalUniqueCells: 0,
    totalPathCells: 0,
    totalMaxPathLength: 0,
    totalAveragePathLength: 0,
    totalSharedCells: 0,
    aStarExpandedNodes: 0,
    connectorReassignments: 0,
    budgetLimits: 0,
  };
  for (let seed = 0; seed < 24; seed++) {
    const input = sized(7, 7, 64, 300000);
    input.profileSnapshot.placement.placementPreference = preference;
    input.profileSnapshot.topology.additionalConnectionCount = {
      min: 1,
      max: 1,
    };
    input.effectiveSettings = settingsOf(input.profileSnapshot);
    const p = await pipeline(input, `preference-${seed}`);
    if (p.stage === "routing" || p.stage === "placement")
      row.placementReached++;
    if (p.status !== "ready" || !("context" in p)) {
      row.failures[`${p.stage}:${p.status}`] =
        (row.failures[`${p.stage}:${p.status}`] ?? 0) + 1;
      continue;
    }
    row.routingReached++;
    const r = await generateCorridors(
      p.context,
      p.composition,
      p.graph,
      p.placement,
    );
    row.aStarExpandedNodes += r.metrics.aStarExpandedNodes;
    row.connectorReassignments += r.metrics.connectorReassignments;
    if (r.status !== "success") {
      row.failures[`routing:${r.status}`] =
        (row.failures[`routing:${r.status}`] ?? 0) + 1;
      if (r.status === "budget-exceeded") row.budgetLimits++;
      continue;
    }
    row.routingSuccess++;
    row.totalUniqueCells += r.plan.statistics.uniqueCorridorCellCount;
    row.totalPathCells += r.plan.statistics.totalPathCellCount;
    row.totalMaxPathLength += r.plan.statistics.maxPathLength;
    row.totalAveragePathLength += r.plan.statistics.averagePathLength;
    row.totalSharedCells += r.plan.statistics.sharedCorridorCellCount;
  }
  preferences.push({
    ...row,
    routingSuccessRate: row.routingSuccess / row.routingReached,
    fullPipelineSuccessRate: row.routingSuccess / row.seeds,
    averageUniqueCells: row.totalUniqueCells / row.routingSuccess,
    averagePathLength: row.totalAveragePathLength / row.routingSuccess,
    averageMaxPathLength: row.totalMaxPathLength / row.routingSuccess,
    averageSharedCells: row.totalSharedCells / row.routingSuccess,
    averageExpandedNodesPerRoutingCall:
      row.aStarExpandedNodes / row.routingReached,
  });
}
const merging = [];
for (const allowMerging of [false, true]) {
  const trials = [];
  for (let seed = 0; seed < 10; seed++) {
    const x = await greedyRoutingFixture(allowMerging, `merge-${seed}`),
      r = await generateCorridors(
        x.context,
        x.composition,
        x.graph,
        x.placement,
      );
    assert.equal(r.status, "success", JSON.stringify(r));
    if (r.status !== "success") throw Error();
    trials.push({
      seed,
      status: r.status,
      totalPathCells: r.plan.statistics.totalPathCellCount,
      uniqueCorridorCells: r.plan.statistics.uniqueCorridorCellCount,
      sharedCells: r.plan.statistics.sharedCorridorCellCount,
      additionalPhysicalAdjacency:
        r.plan.statistics.additionalPhysicalAdjacencyCount,
      metrics: r.metrics,
    });
  }
  merging.push({
    allowMerging,
    seeds: 10,
    fixture:
      "same fixed Piece/rotation/positions/graph/pair geometry; independent valid Recipe per setting",
    successRate: 1,
    trials,
  });
}
const abnormal = [];
for (const [name, x] of [
  ["greedy-failure", await greedyRoutingFixture(false, "greedy-0")],
  [
    "total-impossible",
    await greedyRoutingFixture(false, "greedy-0", (p) => {
      p.routing.maxTotalCorridorCells = 5;
    }),
  ],
] as const) {
  const start = performance.now(),
    r = await generateCorridors(x.context, x.composition, x.graph, x.placement);
  abnormal.push({
    name,
    status: r.status,
    generationMs: performance.now() - start,
    metrics: r.metrics,
  });
}
process.stdout.write(
  JSON.stringify(
    {
      environment: {
        date: "2026-11-30",
        node: process.version,
        platform: process.platform,
        arch: process.arch,
        timing:
          "observational milliseconds; no CI timing threshold; queue timing uses optional external heap spans",
        memory:
          "heap delta includes GC; peak RSS is cumulative process lifetime, not isolated per case",
      },
      results,
      corpus: {
        ...corpus,
        routingSuccessRate: corpus.routingSuccess / corpus.routingReached,
        fullPipelineSuccessRate: corpus.routingSuccess / corpus.seeds,
        averageExpandedNodesPerRoutingCall:
          corpus.aStarExpandedNodes / corpus.routingReached,
        averageConnectorReassignmentsPerRoutingCall:
          corpus.connectorReassignments / corpus.routingReached,
        averageBacktracksPerRoutingCall:
          corpus.backtracks / corpus.routingReached,
        budgetLimitRate: corpus.budgetLimits / corpus.routingReached,
      },
      preferences,
      merging,
      abnormal,
    },
    null,
    2,
  ) + "\n",
);
