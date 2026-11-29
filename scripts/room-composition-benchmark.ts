import { performance } from "node:perf_hooks";
import {
  compositionFixture,
  compositionPiece,
  sampleCompositionFixture,
} from "../tests/fixtures/compositionFixture";
import { settingsOf } from "../src/model/generation/profile";
import type { GenerationInputSnapshot } from "../src/model/generation/snapshot";
import { createGenerationRecipe } from "../src/model/generation/recipe";
import { buildGenerationContext } from "../src/model/generation/context";
import {
  generateRoomComposition,
  validateRoomCompositionPlan,
} from "../src/model/generation/composition";
import { canonicalSerialize } from "../src/model/generation/canonical";
import {
  buildCompositionCandidates,
  modelForRoomCount,
} from "../src/model/generation/composition/candidates";
import { CompositionRun } from "../src/model/generation/composition/runtime";
import { CompositionState } from "../src/model/generation/composition/state";
import { evaluateRoomPiece } from "../src/model/roomThemeResolver";

function sized(
  min: number,
  max: number,
  themes: number,
  work = 100000,
): GenerationInputSnapshot {
  const input = compositionFixture(),
    p = input.profileSnapshot;
  p.scale.roomCount = { min, max };
  p.limits.maxTotalWorkUnits = work;
  p.topology.style = "branching";
  const base = input.roomThemes[0];
  input.roomThemes = Array.from({ length: themes }, (_, i) => ({
    ...structuredClone(base),
    id: `theme-${String(i).padStart(3, "0")}`,
  }));
  input.pieces = [compositionPiece("benchmark", 2, 2, 4)];
  input.effectiveSettings = settingsOf(p);
  return input;
}
const strict = sampleCompositionFixture();
strict.profileSnapshot.scale.roomCount = { min: 8, max: 8 };
strict.profileSnapshot.topology.maxRoomDegree = 3;
strict.effectiveSettings = settingsOf(strict.profileSnapshot);
const impossible = sized(3, 3, 2);
impossible.profileSnapshot.roomComposition.roomThemeRules =
  impossible.roomThemes.map((t) => ({
    id: `required-${t.id}`,
    roomThemeId: t.id,
    minCount: 1,
    maxCount: 2,
    weight: 1,
  }));
impossible.pieces = [compositionPiece("no-ports", 1, 1, 0)];
impossible.effectiveSettings = settingsOf(impossible.profileSnapshot);
const results = [];
const backtracking = compositionFixture();
backtracking.profileSnapshot.roomComposition.defaultRoomThemeWeight = 0;
backtracking.profileSnapshot.roomComposition.roomThemeRules = [
  { id: "ra", roomThemeId: "a", minCount: 0, maxCount: 2, weight: 1000000 },
  { id: "rb", roomThemeId: "b", minCount: 0, maxCount: 2, weight: 0 },
  { id: "rc", roomThemeId: "c", minCount: 0, maxCount: 3, weight: 1 },
];
backtracking.profileSnapshot.roomComposition.adjacencyRules = [
  {
    id: "ab",
    sourceRoomThemeId: "a",
    targetRoomThemeId: "b",
    relation: "required",
  },
  {
    id: "ac",
    sourceRoomThemeId: "a",
    targetRoomThemeId: "c",
    relation: "forbidden",
  },
  {
    id: "bc",
    sourceRoomThemeId: "b",
    targetRoomThemeId: "c",
    relation: "forbidden",
  },
];
backtracking.pieces = [
  compositionPiece("one", 1, 1, 1),
  compositionPiece("four", 1, 1, 4),
];
backtracking.roomThemes[1].pieceSelection = {
  mode: "explicit",
  includePieceIds: ["one"],
  excludePieceIds: [],
  tags: { allOf: [], anyOf: [], noneOf: [] },
};
backtracking.effectiveSettings = settingsOf(backtracking.profileSnapshot);
const exhausted = compositionFixture();
exhausted.profileSnapshot.limits.maxCompositionAttempts = 3;
exhausted.profileSnapshot.roomComposition.defaultRoomThemeWeight = 0;
exhausted.profileSnapshot.roomComposition.roomThemeRules = [
  { id: "ra", roomThemeId: "a", minCount: 0, maxCount: 1, weight: 1 },
  { id: "rb", roomThemeId: "b", minCount: 0, maxCount: 2, weight: 0 },
];
exhausted.profileSnapshot.roomComposition.adjacencyRules = [
  {
    id: "ab",
    sourceRoomThemeId: "a",
    targetRoomThemeId: "b",
    relation: "required",
  },
];
exhausted.effectiveSettings = settingsOf(exhausted.profileSnapshot);
for (const [name, input] of [
  ["small", sized(5, 10, 10)],
  ["medium", sized(20, 40, 30)],
  ["large", sized(80, 100, 100)],
  ["upper-limit", sized(200, 200, 100, 1_000_000)],
  ["upper-default-budget", sized(200, 200, 100)],
  ["strict", strict],
  ["backtracking", backtracking],
  ["search-exhausted", exhausted],
  ["impossible", impossible],
] as const) {
  const ready = await buildGenerationContext(
    await createGenerationRecipe(input, "performance"),
  );
  if (ready.status !== "ready") throw new Error(JSON.stringify(ready));
  const candidateRun = new CompositionRun(ready.context),
    start = performance.now();
  const baseCandidates = buildCompositionCandidates(
    ready.context,
    candidateRun,
  );
  const candidateMs = performance.now() - start;
  const pieceStart = performance.now();
  for (const theme of input.roomThemes)
    for (const piece of input.pieces)
      for (const rotation of input.profileSnapshot.placement.allowedRotations)
        evaluateRoomPiece(piece, theme.pieceConstraints, rotation);
  const pieceStructureEvaluationMs = performance.now() - pieceStart;
  const dependencyRun = new CompositionRun(ready.context),
    model = modelForRoomCount(
      ready.context,
      baseCandidates,
      input.profileSnapshot.scale.roomCount.min,
      dependencyRun,
    ),
    dependencyState = new CompositionState(model, ready.context, dependencyRun),
    dependencyStart = performance.now();
  dependencyState.initialize();
  const dependencyExpansionMs = performance.now() - dependencyStart;
  const trials = [];
  for (let i = 0; i < 5; i++) {
    const begin = performance.now(),
      result = await generateRoomComposition(ready.context, {
        attemptIndex: i,
      }),
      generationMs = performance.now() - begin;
    let validationMs: number | null = null,
      bytes = 0;
    if (result.status === "success") {
      const v = performance.now();
      const validation = validateRoomCompositionPlan(
        ready.context,
        result.plan,
      );
      validationMs = performance.now() - v;
      if (!validation.valid) throw new Error(JSON.stringify(validation));
      bytes = new TextEncoder().encode(canonicalSerialize(result.plan)).length;
    }
    trials.push({
      status: result.status,
      generationMs: Number(generationMs.toFixed(3)),
      validationMs:
        validationMs === null ? null : Number(validationMs.toFixed(3)),
      planBytes: bytes,
      roomCount: result.status === "success" ? result.plan.roomCount : null,
      metrics: result.metrics,
    });
  }
  results.push({
    name,
    roomRange: input.profileSnapshot.scale.roomCount,
    themeCandidates: input.roomThemes.length,
    workLimit: input.profileSnapshot.limits.maxTotalWorkUnits,
    candidateResolutionMs: Number(candidateMs.toFixed(3)),
    pieceStructureEvaluationMs: Number(pieceStructureEvaluationMs.toFixed(3)),
    dependencyExpansionMs: Number(dependencyExpansionMs.toFixed(3)),
    candidateWork: candidateRun.metrics,
    successRate:
      trials.filter((t) => t.status === "success").length / trials.length,
    trials,
  });
}
let success = 0,
  nodes = 0,
  backtracks = 0,
  work = 0;
const input = sampleCompositionFixture();
for (let i = 0; i < 100; i++) {
  const c = await buildGenerationContext(
    await createGenerationRecipe(input, `sample-${i}`),
  );
  if (c.status !== "ready") throw new Error("corpus context");
  const r = await generateRoomComposition(c.context);
  if (r.status === "success") success++;
  nodes += r.metrics.searchNodes;
  backtracks += r.metrics.backtrackSteps;
  work += r.metrics.workUnits;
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
      },
      results,
      seedCorpus: {
        seeds: 100,
        successRate: success / 100,
        averageNodes: nodes / 100,
        averageBacktracks: backtracks / 100,
        averageWork: work / 100,
      },
    },
    null,
    2,
  ) + "\n",
);
