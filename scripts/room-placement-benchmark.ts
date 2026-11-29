import { performance } from "node:perf_hooks";
import {
  compositionFixture,
  compositionPiece,
  sampleCompositionFixture,
} from "../tests/fixtures/compositionFixture";
import { settingsOf } from "../src/model/generation/profile";
import { createGenerationRecipe } from "../src/model/generation/recipe";
import { buildGenerationContext } from "../src/model/generation/context";
import { generateRoomComposition } from "../src/model/generation/composition";
import { generateDungeonGraph } from "../src/model/generation/graph";
import {
  generateRoomPlacement,
  validateRoomPlacementPlan,
  preparePlacementVariant,
  PlacementOccupancyGrid,
} from "../src/model/generation/placement";
import { preparePlacementModel } from "../src/model/generation/placement/model";
import { PlacementRun } from "../src/model/generation/placement/runtime";
import {
  evaluatePhysicalConnectors,
  FreeSpaceConnectivity,
  isPhysicalEvaluation,
} from "../src/model/generation/placement/connectors";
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
const impossible = sized(3, 3, 4, 200000);
impossible.profileSnapshot.placement.roomClearanceCells = 4;
impossible.profileSnapshot.topology.additionalConnectionCount = {
  min: 0,
  max: 0,
};
impossible.profileSnapshot.limits.maxPlacementAttempts = 200;
impossible.pieces = [compositionPiece("one", 1, 1, 4)];
impossible.effectiveSettings = settingsOf(impossible.profileSnapshot);
const proof = sized(2, 2, 4, 100000);
proof.profileSnapshot.placement.roomClearanceCells = 6;
proof.profileSnapshot.topology.additionalConnectionCount = { min: 0, max: 0 };
proof.effectiveSettings = settingsOf(proof.profileSnapshot);
const results = [];
for (const [name, input] of [
  ["small", sized(5, 10, 64, 100000)],
  ["medium", sized(20, 40, 128, 1000000)],
  ["medium-default-budget", sized(20, 40, 128, 100000)],
  ["large", sized(80, 100, 256, 5000000)],
  ["upper-limit", sized(200, 200, 512, 10000000)],
  ["high-density", sized(8, 8, 10, 1000000)],
  ["nonrectangular-strict", strict],
  ["search-exhausted", impossible],
  ["proven-impossible", proof],
] as const) {
  const ready = await buildGenerationContext(
    await createGenerationRecipe(input, "placement-performance"),
  );
  if (ready.status !== "ready") throw Error(JSON.stringify(ready));
  const context = ready.context,
    comp = await generateRoomComposition(context);
  if (comp.status !== "success") {
    results.push({
      name,
      stage: "composition",
      status: comp.status,
      metrics: comp.metrics,
    });
    continue;
  }
  const graph = await generateDungeonGraph(context, comp.plan);
  if (graph.status !== "success") {
    results.push({
      name,
      stage: "graph",
      status: graph.status,
      metrics: graph.metrics,
    });
    continue;
  }
  const geometryStart = performance.now();
  for (const p of input.pieces)
    for (const rotation of input.profileSnapshot.placement.allowedRotations)
      preparePlacementVariant(p, rotation, ["corridor", "door", "secret"]);
  const geometryMs = performance.now() - geometryStart;
  const gridStart = performance.now(),
    grid = new PlacementOccupancyGrid(
      {
        width: input.profileSnapshot.scale.maxMapWidthCells,
        height: input.profileSnapshot.scale.maxMapHeightCells,
      },
      input.profileSnapshot.placement.roomClearanceCells,
    ),
    gridInitMs = performance.now() - gridStart;
  grid.occupy("benchmark", [{ x: 0, y: 0 }]);
  const collisionStart = performance.now();
  for (let i = 0; i < 1000; i++)
    grid.isOccupied({
      x: i % grid.width,
      y: Math.floor(i / grid.width) % grid.height,
    });
  const collision1000Ms = performance.now() - collisionStart,
    clearanceStart = performance.now();
  for (let i = 0; i < 1000; i++)
    grid.clearanceCount({
      x: i % grid.width,
      y: Math.floor(i / grid.width) % grid.height,
    });
  const clearance1000Ms = performance.now() - clearanceStart;
  const trials = [];
  let connectorEvaluationMs: number | null = null,
    floodFillMs: number | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const before = process.memoryUsage(),
      start = performance.now(),
      r = await generateRoomPlacement(context, comp.plan, graph.plan, {
        attemptIndex: attempt,
      }),
      generationMs = performance.now() - start;
    let validationMs: number | null = null,
      bytes = 0,
      statistics = null;
    if (r.status === "success") {
      const start = performance.now(),
        v = await validateRoomPlacementPlan(
          context,
          comp.plan,
          graph.plan,
          r.plan,
        );
      validationMs = performance.now() - start;
      if (!v.valid) throw Error(JSON.stringify(v));
      bytes = Buffer.byteLength(canonicalSerialize(r.plan));
      statistics = r.plan.statistics;
      if (connectorEvaluationMs === null) {
        const run = new PlacementRun(context),
          model = await preparePlacementModel(
            context,
            comp.plan,
            graph.plan,
            run,
          ),
          occupancy = new PlacementOccupancyGrid(
            model.bounds,
            context.settings.placement.roomClearanceCells,
          );
        for (const room of r.plan.rooms)
          occupancy.occupy(room.roomKey, room.cells, run.tick);
        const placements = new Map(
            r.plan.rooms.map((room) => [room.roomKey, room]),
          ),
          start = performance.now();
        const physical = evaluatePhysicalConnectors(
          model,
          placements,
          occupancy,
          run,
        );
        connectorEvaluationMs = performance.now() - start;
        if (!isPhysicalEvaluation(physical))
          throw Error(JSON.stringify(physical));
        const floodStart = performance.now(),
          free = new FreeSpaceConnectivity(occupancy);
        for (const e of physical.connections)
          for (const p of e.candidates) {
            if (p.direct) continue;
            const a = placements
                .get(e.sourceRoomKey)!
                .connectors.find((c) => c.id === p.sourceConnectorId)!,
              b = placements
                .get(e.targetRoomKey)!
                .connectors.find((c) => c.id === p.targetConnectorId)!;
            free.same(a.outside, b.outside, run);
          }
        floodFillMs = performance.now() - floodStart;
      }
    }
    if (r.status === "invalid-input") throw Error(JSON.stringify(r));
    trials.push({
      status: r.status,
      generationMs,
      validationMs,
      heapDeltaBytes: process.memoryUsage().heapUsed - before.heapUsed,
      processPeakRssKiB: process.resourceUsage().maxRSS,
      planBytes: bytes,
      statistics,
      metrics: r.metrics,
    });
  }
  results.push({
    name,
    roomCount: comp.plan.roomCount,
    mapWidth: grid.width,
    workLimit: context.settings.limits.maxTotalWorkUnits,
    candidateLimit: context.settings.limits.maxPlacementAttempts,
    geometryMs,
    gridInitMs,
    collision1000Ms,
    clearance1000Ms,
    connectorEvaluationMs,
    floodFillMs,
    successRate:
      trials.filter((t) => t.status === "success").length / trials.length,
    budgetLimitRate:
      trials.filter((t) => t.status === "budget-exceeded").length /
      trials.length,
    trials,
  });
}
const corpus = {
  seeds: 100,
  compositionSuccess: 0,
  graphSuccess: 0,
  placementSuccess: 0,
  failures: {} as Record<string, number>,
  budgetLimits: 0,
  totalNodes: 0,
  totalBacktracks: 0,
  totalOccupancyRatio: 0,
  totalPairCandidates: 0,
};
for (let seed = 0; seed < 100; seed++) {
  const c = await buildGenerationContext(
    await createGenerationRecipe(strict, `placement-corpus-${seed}`),
  );
  if (c.status !== "ready") throw Error();
  const comp = await generateRoomComposition(c.context);
  if (comp.status !== "success") {
    corpus.failures[`composition:${comp.status}`] =
      (corpus.failures[`composition:${comp.status}`] ?? 0) + 1;
    continue;
  }
  corpus.compositionSuccess++;
  const graph = await generateDungeonGraph(c.context, comp.plan);
  if (graph.status !== "success") {
    corpus.failures[`graph:${graph.status}`] =
      (corpus.failures[`graph:${graph.status}`] ?? 0) + 1;
    continue;
  }
  corpus.graphSuccess++;
  const r = await generateRoomPlacement(c.context, comp.plan, graph.plan);
  corpus.totalNodes += r.metrics.searchNodes;
  corpus.totalBacktracks += r.metrics.backtrackSteps;
  if (r.status !== "success") {
    corpus.failures[`placement:${r.status}`] =
      (corpus.failures[`placement:${r.status}`] ?? 0) + 1;
    if (r.status === "budget-exceeded") corpus.budgetLimits++;
    continue;
  }
  corpus.placementSuccess++;
  corpus.totalOccupancyRatio += r.plan.statistics.roomOccupancyRatio;
  corpus.totalPairCandidates += r.plan.statistics.connectorPairCandidateCount;
}
const preferences = [];
for (const preference of ["compact", "balanced", "spread-out"] as const) {
  let success = 0,
    area = 0,
    ratio = 0,
    distance = 0;
  for (let seed = 0; seed < 24; seed++) {
    const input = sized(7, 7, 64, 300000);
    input.profileSnapshot.placement.placementPreference = preference;
    input.profileSnapshot.topology.additionalConnectionCount = {
      min: 1,
      max: 1,
    };
    input.effectiveSettings = settingsOf(input.profileSnapshot);
    const c = await buildGenerationContext(
      await createGenerationRecipe(input, `preference-${seed}`),
    );
    if (c.status !== "ready") throw Error();
    const comp = await generateRoomComposition(c.context);
    if (comp.status !== "success") throw Error();
    const graph = await generateDungeonGraph(c.context, comp.plan);
    if (graph.status !== "success") throw Error();
    const r = await generateRoomPlacement(c.context, comp.plan, graph.plan);
    if (r.status !== "success") continue;
    success++;
    area += r.plan.statistics.occupiedBoundingArea;
    ratio += r.plan.statistics.roomOccupancyRatio;
    distance += r.plan.statistics.averageConnectionLowerBound;
  }
  preferences.push({
    preference,
    seeds: 24,
    successRate: success / 24,
    averageBoundingArea: area / success,
    averageRoomOccupancyRatio: ratio / success,
    averageConnectionLowerBound: distance / success,
  });
}
process.stdout.write(
  JSON.stringify(
    {
      environment: {
        date: "2026-11-29",
        node: process.version,
        platform: process.platform,
        arch: process.arch,
        timing: "observational milliseconds; no CI timing threshold",
        memory:
          "heap delta includes GC; processPeakRssKiB is cumulative process lifetime peak, not isolated per case",
      },
      results,
      corpus: {
        ...corpus,
        averageNodes: corpus.totalNodes / corpus.seeds,
        averageBacktracks: corpus.totalBacktracks / corpus.seeds,
        averageOccupancyRatio:
          corpus.totalOccupancyRatio / corpus.placementSuccess,
        averagePairCandidates:
          corpus.totalPairCandidates / corpus.placementSuccess,
        budgetLimitRate: corpus.budgetLimits / corpus.seeds,
      },
      preferences,
    },
    null,
    2,
  ) + "\n",
);
