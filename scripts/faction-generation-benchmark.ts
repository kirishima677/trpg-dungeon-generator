import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  factionLineFixture,
  enableFactionInput,
  generationFaction,
  factionPipeline,
} from "../tests/fixtures/factionGenerationFixture";
import {
  compositionFixture,
  sampleCompositionFixture,
  compositionPiece,
} from "../tests/fixtures/compositionFixture";
import { greedyRoutingFixture } from "../tests/fixtures/fixedRoutingFixture";
import { generateCorridors } from "../src/model/generation/corridors";
import {
  generateFactionTerritories,
  validateFactionTerritoryPlan,
} from "../src/model/generation/factions";
import { FactionRun } from "../src/model/generation/factions/runtime";
import { prepareFactionModel } from "../src/model/generation/factions/model";
import {
  selectFactions,
  assignSeeds,
  expandTerritories,
} from "../src/model/generation/factions/search";
import { finalizeFactionPlan } from "../src/model/generation/factions/plan";
import { validateFactionsUsingModel } from "../src/model/generation/factions/validation";
import { canonicalSerialize } from "../src/model/generation/canonical";
import type { GenerationContext } from "../src/model/generation/context";
import type { RoomCompositionPlan } from "../src/model/generation/composition";
import type { DungeonGraphPlan } from "../src/model/generation/graph";
import type { RoomPlacementPlan } from "../src/model/generation/placement";
import type { CorridorPlan } from "../src/model/generation/corridors";
type Input = {
  context: GenerationContext;
  composition: RoomCompositionPlan;
  graph: DungeonGraphPlan;
  placement: RoomPlacementPlan;
  corridors: CorridorPlan;
};
const observations: unknown[] = [];
async function measure(
  label: string,
  x: Input,
  wholePipelineMilliseconds: number | null = null,
) {
  const before = process.memoryUsage(),
    start = performance.now(),
    r = await generateFactionTerritories(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
    ),
    milliseconds = performance.now() - start;
  const validationStart = performance.now(),
    validation =
      r.status === "success"
        ? await validateFactionTerritoryPlan(
            x.context,
            x.composition,
            x.graph,
            x.placement,
            x.corridors,
            r.plan,
          )
        : undefined,
    validationMilliseconds = performance.now() - validationStart;
  if (validation)
    assert.equal(validation.valid, true, JSON.stringify(validation));
  const after = process.memoryUsage();
  const row = {
    label,
    status: r.status,
    milliseconds,
    wholePipelineMilliseconds,
    validationMilliseconds: validation ? validationMilliseconds : null,
    workUnits: r.metrics.workUnits,
    metrics: r.metrics,
    planBytes:
      r.status === "success"
        ? Buffer.byteLength(canonicalSerialize(r.plan))
        : null,
    statistics: r.status === "success" ? r.plan.statistics : null,
    heapDelta: after.heapUsed - before.heapUsed,
    processPeakRssBytes: process.resourceUsage().maxRSS * 1024,
    diagnostics: r.diagnostics.map((d) => d.code),
  };
  observations.push(row);
  return r;
}
// Feasible pinned layouts isolate this stage from the known upstream Routing search limits.
for (const [label, n, f] of [
  ["small", 8, 2],
  ["medium", 32, 4],
  ["large", 96, 8],
  ["upper", 200, 8],
  ["upper-factions", 200, 50],
] as const) {
  for (let trial = 0; trial < 3; trial++) {
    const start = performance.now(),
      x = await factionLineFixture(
        n,
        (input) => enableFactionInput(input, f),
        `faction-benchmark-${label}-${trial}`,
      );
    await measure(`${label}-${trial}`, x, performance.now() - start);
  }
}
// Same coordinates, normal edges, Piece and explicit per-theme room counts. Rebuild valid identities per Profile.
for (const preference of ["compact", "distributed", "mixed"] as const)
  for (let trial = 0; trial < 12; trial++) {
    const x = await factionLineFixture(
      18,
      (i) => {
        enableFactionInput(i, 3);
        i.profileSnapshot.factions.territoryPreference = preference;
        i.profileSnapshot.factions.allowContestedRooms = true;
      },
      `preference-${trial}`,
    );
    await measure(`preference-${preference}-${trial}`, x);
  }
for (const merge of [false, true])
  for (let trial = 0; trial < 5; trial++) {
    const x = await greedyRoutingFixture(
        merge,
        `merge-${trial}`,
        (p) => (p.limits.maxTotalWorkUnits = 1000000),
        (i) => enableFactionInput(i, 2),
      ),
      r = await generateCorridors(
        x.context,
        x.composition,
        x.graph,
        x.placement,
      );
    assert.equal(r.status, "success");
    if (r.status !== "success") throw Error();
    await measure(`merge-${merge}-${trial}`, { ...x, corridors: r.plan });
  }
for (const style of [
  "linear",
  "branching",
  "loop-rich",
  "hub-and-spoke",
  "mixed",
] as const)
  for (let trial = 0; trial < 5; trial++) {
    const i = compositionFixture(),
      p = i.profileSnapshot;
    enableFactionInput(i, 2);
    p.scale.roomCount = { min: 8, max: 8 };
    p.scale.maxMapWidthCells = 24;
    p.scale.maxMapHeightCells = 24;
    p.topology.style = style;
    p.topology.maxRoomDegree = 8;
    p.topology.additionalConnectionCount = {
      min: style === "loop-rich" ? 3 : 0,
      max: style === "loop-rich" ? 3 : 0,
    };
    p.limits.maxTotalWorkUnits = 1000000;
    i.pieces = [compositionPiece("eight-ports", 2, 2, 8)];
    const start = performance.now(),
      x = await factionPipeline(i, `topology-${trial}`);
    if (x.stage === "complete")
      await measure(`topology-${style}-${trial}`, x, performance.now() - start);
    else
      observations.push({
        label: `topology-${style}-${trial}`,
        upstreamFailure: x.stage,
        status: x.status,
        wholePipelineMilliseconds: performance.now() - start,
      });
  }
const corpus = {
    seeds: 100,
    composition: 0,
    graph: 0,
    placement: 0,
    routing: 0,
    faction: 0,
    validated: 0,
    failures: {} as Record<string, number>,
  },
  sample = sampleCompositionFixture();
enableFactionInput(sample, 2);
sample.profileSnapshot.scale.maxMapWidthCells = 64;
sample.profileSnapshot.scale.maxMapHeightCells = 64;
sample.profileSnapshot.limits.maxTotalWorkUnits = 500000;
for (let seed = 0; seed < 100; seed++) {
  const start = performance.now(),
    x = await factionPipeline(sample, `placement-corpus-${seed}`),
    stages = ["composition", "graph", "placement", "routing"];
  for (const [index, stage] of stages.entries())
    if (x.stage === "complete" || stages.indexOf(x.stage) > index)
      corpus[stage as "composition"]++;
  if (x.stage !== "complete") {
    const k = `${x.stage}:${x.status}`;
    corpus.failures[k] = (corpus.failures[k] ?? 0) + 1;
    continue;
  }
  const r = await measure(`corpus-${seed}`, x, performance.now() - start);
  if (r.status === "success") {
    corpus.faction++;
    corpus.validated++;
  } else {
    const k = `faction:${r.status}`;
    corpus.failures[k] = (corpus.failures[k] ?? 0) + 1;
  }
}
for (const [label, change] of [
  [
    "seed-collision",
    (i: Parameters<typeof enableFactionInput>[0]) => {
      i.profileSnapshot.factions.allowUnclaimedRooms = true;
      i.factions = [
        generationFaction("a", ["theme-0"]),
        generationFaction("b", ["theme-0"]),
      ];
    },
  ],
  [
    "room-ineligible",
    (i: Parameters<typeof enableFactionInput>[0]) => {
      i.factions = [
        generationFaction("a", ["theme-0"]),
        generationFaction("b", ["theme-1"]),
      ];
    },
  ],
] as const) {
  const x = await factionLineFixture(6, change);
  await measure(label, x);
}
// An exact staged replay measures available boundaries, with no clocks inside domain code.
const micro = await factionLineFixture(32, (i) => enableFactionInput(i, 4)),
  run = new FactionRun(micro.context),
  phaseMilliseconds: Record<string, number> = {};
async function timed<T>(label: string, fn: () => T | Promise<T>): Promise<T> {
  const s = performance.now(),
    v = await fn();
  phaseMilliseconds[label] = performance.now() - s;
  return v;
}
const model = await timed(
    "upstreamValidationCandidateEligibilityAndTerritoryGraph",
    () =>
      prepareFactionModel(
        micro.context,
        micro.composition,
        micro.graph,
        micro.placement,
        micro.corridors,
        run,
      ),
  ),
  selected = await timed("factionSelection", () =>
    selectFactions(model, 0, run),
  ),
  factions = await timed("seedAssignmentIncludingCommonDistances", () =>
    assignSeeds(model, selected, 0, run),
  ),
  controls = await timed("eligibleDistancesExpansionAndRepair", () =>
    expandTerritories(model, factions, 0, run),
  ),
  plan = await timed("frontiersStatisticsAndComponentEvaluation", () =>
    finalizeFactionPlan(model, factions, [], controls, 0, run),
  );
assert.equal(
  await timed("finalValidatorWithoutRepeatingUpstream", () =>
    validateFactionsUsingModel(model, plan, run),
  ),
  undefined,
);
const generated = await generateFactionTerritories(
  micro.context,
  micro.composition,
  micro.graph,
  micro.placement,
  micro.corridors,
);
assert.equal(generated.status, "success");
if (generated.status !== "success") throw Error();
assert.equal(canonicalSerialize(plan), canonicalSerialize(generated.plan));
process.stdout.write(
  JSON.stringify(
    {
      schemaVersion: "1.0.0",
      factionGenerationVersion: "faction-generation-v1",
      runtime: {
        node: process.version,
        platform: process.platform,
        arch: process.arch,
      },
      notes: {
        limits:
          "unchanged; pinned cases use 10,000,000 work units, fixed corpus 500,000, generated topology 1,000,000",
        pinnedLayouts:
          "Feasible line layouts; not a claim that arbitrary generated 200-room Routing succeeds.",
        wholePipelineMilliseconds:
          "Upstream time only; add milliseconds for full pipeline, preparation included for generated inputs.",
        memory:
          "maxRSS (KiB) converted to bytes is cumulative process peak, not per-case peak; heap delta includes GC.",
        phaseTiming:
          "Staged exact replay at existing boundaries; candidate resolution, eligibility and graph construction are combined. Individual BFS/Dijkstra, repair, and candidate subphase timings are unmeasured.",
        corpus:
          "Same 100 seed strings as Phase 3-05/06, with Faction-enabled Snapshot and changed fingerprint. Upstream outputs can therefore differ.",
        repair:
          "Included in expansion; territoryRepairs counter measures accepted moves.",
      },
      corpus,
      phaseMilliseconds,
      observations,
    },
    null,
    2,
  ),
);
