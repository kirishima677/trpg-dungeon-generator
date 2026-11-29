import { performance } from "node:perf_hooks";
import {
  compositionFixture,
  compositionPiece,
  sampleCompositionFixture,
} from "../tests/fixtures/compositionFixture";
import { bottleneckGraphFixture } from "../tests/fixtures/graphFixture";
import { settingsOf } from "../src/model/generation/profile";
import { createGenerationRecipe } from "../src/model/generation/recipe";
import { buildGenerationContext } from "../src/model/generation/context";
import { generateRoomComposition } from "../src/model/generation/composition";
import {
  generateDungeonGraph,
  validateDungeonGraphPlan,
} from "../src/model/generation/graph";
import { GraphRun } from "../src/model/generation/graph/runtime";
import { prepareGraphInput } from "../src/model/generation/graph/input";
import { buildGraphModel } from "../src/model/generation/graph/model";
import { filterMatchingPieces } from "../src/model/generation/graph/connectorMatching";
import { canonicalSerialize } from "../src/model/generation/canonical";

function sized(min: number, max: number, work = 100000) {
  const input = compositionFixture(),
    p = input.profileSnapshot;
  p.scale.roomCount = { min, max };
  p.topology.additionalConnectionCount = { min: 1, max: 3 };
  p.limits.maxTotalWorkUnits = work;
  input.pieces = [compositionPiece("ports", 2, 2, 4)];
  p.roomComposition.roomThemeRules = input.roomThemes.map((t) => ({
    id: t.id,
    roomThemeId: t.id,
    minCount: 1,
    weight: 1,
  }));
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
strict.effectiveSettings = settingsOf(strict.profileSnapshot);
const results = [];
for (const [name, input] of [
  ["small", sized(5, 10)],
  ["medium", sized(20, 40)],
  ["large", sized(80, 100, 1000000)],
  ["large-default-budget", sized(80, 100)],
  ["upper-dense", sized(200, 200, 2000000)],
  ["upper-default-budget", sized(200, 200)],
  ["strict", strict],
  ["search-exhausted", bottleneckGraphFixture()],
] as const) {
  const context = await buildGenerationContext(
    await createGenerationRecipe(input, "graph-performance"),
  );
  if (context.status !== "ready") throw Error(JSON.stringify(context));
  const comp = await generateRoomComposition(context.context);
  if (comp.status !== "success") {
    results.push({
      name,
      stage: "room-composition",
      status: comp.status,
      metrics: comp.metrics,
    });
    continue;
  }
  const run = new GraphRun(context.context);
  let potentialMs: number | null = null,
    matchingMs: number | null = null,
    potentialStatus = "complete";
  try {
    const data = await prepareGraphInput(context.context, comp.plan, run),
      start = performance.now();
    buildGraphModel(context.context, data.composition, data.identity, run);
    potentialMs = performance.now() - start;
    const matchStart = performance.now();
    for (const room of comp.plan.rooms)
      filterMatchingPieces(room.pieceCandidates, [
        "corridor",
        "door",
        "secret",
      ]);
    matchingMs = performance.now() - matchStart;
  } catch (e) {
    potentialStatus = (e as Error).message;
  }
  const trials = [];
  for (let i = 0; i < 3; i++) {
    const before = process.memoryUsage().heapUsed,
      start = performance.now(),
      graph = await generateDungeonGraph(context.context, comp.plan, {
        attemptIndex: i,
      }),
      generationMs = performance.now() - start;
    let validationMs: number | null = null,
      bytes = 0;
    if (graph.status === "success") {
      const start = performance.now(),
        v = await validateDungeonGraphPlan(
          context.context,
          comp.plan,
          graph.plan,
        );
      validationMs = performance.now() - start;
      if (!v.valid) throw Error(JSON.stringify(v));
      bytes = Buffer.byteLength(canonicalSerialize(graph.plan));
    }
    trials.push({
      status: graph.status,
      generationMs,
      validationMs,
      heapDeltaBytes: process.memoryUsage().heapUsed - before,
      planBytes: bytes,
      metrics: graph.metrics,
    });
  }
  results.push({
    name,
    roomCount: comp.plan.roomCount,
    workLimit: input.profileSnapshot.limits.maxTotalWorkUnits,
    potentialStatus,
    potentialMs,
    matchingBatchMs: matchingMs,
    matchingBatchDescription:
      "one corridor+door+secret query per room; measured separately without search cache",
    successRate:
      trials.filter((t) => t.status === "success").length / trials.length,
    budgetLimitRate:
      trials.filter((t) => t.status === "budget-exceeded").length /
      trials.length,
    trials,
  });
}
const styles = [];
for (const style of [
  "linear",
  "branching",
  "loop-rich",
  "hub-and-spoke",
  "mixed",
] as const) {
  let success = 0,
    leaves = 0,
    branches = 0,
    degree = 0,
    cycles = 0,
    diameter = 0,
    work = 0,
    backtracks = 0;
  for (let seed = 0; seed < 50; seed++) {
    const input = sized(12, 12, 500000),
      p = input.profileSnapshot;
    p.topology.style = style;
    p.topology.additionalConnectionCount = { min: 0, max: 4 };
    p.topology.branchingPreference = 1;
    p.topology.deadEndPreference = 0.5;
    p.roomComposition.adjacencyRules = [];
    input.pieces = [compositionPiece("ports", 3, 3, 8)];
    p.topology.maxRoomDegree = 8;
    input.effectiveSettings = settingsOf(p);
    const c = await buildGenerationContext(
      await createGenerationRecipe(input, `style-${seed}`),
    );
    if (c.status !== "ready") throw Error();
    const comp = await generateRoomComposition(c.context);
    if (comp.status !== "success") throw Error();
    const g = await generateDungeonGraph(c.context, comp.plan);
    if (g.status !== "success") continue;
    success++;
    const s = g.plan.statistics;
    leaves += s.leafCount;
    branches += s.branchingVertexCount;
    degree += s.maxDegree;
    cycles += s.independentCycleCount;
    diameter += s.diameter!;
    work += g.metrics.workUnits;
    backtracks += g.metrics.backtrackSteps;
  }
  styles.push({
    style,
    seeds: 50,
    successRate: success / 50,
    averageLeafCount: leaves / success,
    averageBranchingVertices: branches / success,
    averageMaxDegree: degree / success,
    averageCycles: cycles / success,
    averageDiameter: diameter / success,
    averageWork: work / success,
    averageBacktracks: backtracks / success,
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
        timing: "observational milliseconds, no CI timing threshold",
        memory: "observational heap delta, includes GC effects",
      },
      results,
      styles,
    },
    null,
    2,
  ) + "\n",
);
