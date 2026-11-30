import { performance } from "node:perf_hooks";
import { cpus, totalmem, release } from "node:os";
import {
  sampleCompositionFixture,
  compositionFixture,
  compositionPiece,
} from "../tests/fixtures/compositionFixture";
import { enableFactionInput } from "../tests/fixtures/factionGenerationFixture";
import { enableEncounterInput } from "../tests/fixtures/encounterGenerationFixture";
import {
  integratedContext,
  integratedTime,
} from "../tests/fixtures/integratedGenerationFixture";
import {
  IntegratedRun,
  IntegratedStop,
  generationIdentity,
} from "../src/model/generation/integrated/runtime";
import { executePipeline } from "../src/model/generation/integrated/pipeline";
import { executeGenerationStage } from "../src/model/generation/integrated/stages";
import {
  DEFAULT_PIPELINE_POLICY,
  assemblyReserve,
} from "../src/model/generation/integrated/retry";
import type { PipelinePolicy } from "../src/model/generation/integrated/retry";
import {
  buildIntegratedPlan,
  validateIntegratedUsingRun,
} from "../src/model/generation/integrated/validation";
import { generateDungeon } from "../src/model/generation/integrated";
import { createGenerationWorkBudget } from "../src/model/generation/workBudget";
import { integratedDiagnostic } from "../src/model/generation/integrated/runtime";
import { assembleDungeonDocument } from "../src/application/generation/assembly";
import type { GenerationInputSnapshot } from "../src/model/generation/snapshot";
import { canonicalSerialize } from "../src/model/generation/canonical";
const results: Record<string, unknown>[] = [];
function corpusInput() {
  const i = sampleCompositionFixture();
  enableFactionInput(i, 2);
  enableEncounterInput(i);
  i.profileSnapshot.scale.maxMapWidthCells = 64;
  i.profileSnapshot.scale.maxMapHeightCells = 64;
  i.profileSnapshot.limits.maxTotalWorkUnits = 500000;
  return i;
}
async function measure(
  label: string,
  input: GenerationInputSnapshot,
  seed: string,
  policy?: PipelinePolicy,
) {
  const totalStart = performance.now(),
    context = await integratedContext(input, seed),
    prepareMs = performance.now() - totalStart,
    start = performance.now(),
    stageTimes: Record<string, number> = {},
    started = new Map<string, number>();
  const onProgress = (e: { stage: string; phase: string }) => {
    if (e.phase === "started") started.set(e.stage, performance.now());
    if (["succeeded", "failed", "cancelled"].includes(e.phase)) {
      const t = started.get(e.stage);
      if (t !== undefined) {
        stageTimes[e.stage] =
          (stageTimes[e.stage] ?? 0) + performance.now() - t;
        started.delete(e.stage);
      }
    }
  };
  let report,
    plan,
    document,
    status: string,
    validationSucceeded = false;
  const budget = createGenerationWorkBudget(
    context.settings.limits.maxTotalWorkUnits,
  );
  if (!policy) {
    const r = await generateDungeon(context, { budget, onProgress });
    status = r.status;
    report = structuredClone(r.report);
    if (r.status === "success") {
      plan = r.plan;
      validationSucceeded = true;
    }
  } else {
    const run = new IntegratedRun(context, { budget, onProgress });
    let validating = false,
      validationStart = 0,
      validationLimit = 0;
    try {
      run.report.recipeIdentity = await generationIdentity(
        context.recipe,
        (u) => run.tick(u),
      );
      const plans = await executePipeline(run, executeGenerationStage, policy);
      plan = buildIntegratedPlan(
        context,
        run.report.recipeIdentity,
        plans,
        run.attempts,
      );
      const vb = run.view(
        Math.max(0, run.budget.remaining - assemblyReserve(run.budget.limit)),
      );
      validationStart = run.budget.used;
      validationLimit = vb.limit;
      validating = true;
      run.notify("integrated-validation", "started");
      await validateIntegratedUsingRun(run, plan, vb);
      validationSucceeded = true;
      run.notify("integrated-validation", "succeeded");
      run.report.stages.push({
        stage: "integrated-validation",
        attemptPath: { ...run.attempts },
        inputIdentity: run.report.recipeIdentity,
        status: "success",
        allocatedWorkUnits: vb.limit,
        consumedWorkUnits: run.budget.used - validationStart,
        diagnosticCodes: [],
        reusedCheckpoints: [],
      });
      status = "success";
    } catch (e) {
      status = e instanceof IntegratedStop ? e.status : "validation-failed";
      const code = e instanceof IntegratedStop ? e.code : "BENCHMARK_EXCEPTION";
      run.diagnostic(
        integratedDiagnostic(
          code,
          e instanceof Error ? e.message : "benchmark failed",
        ),
      );
      if (validating) {
        run.notify("integrated-validation", "failed");
        run.report.stages.push({
          stage: "integrated-validation",
          attemptPath: { ...run.attempts },
          inputIdentity: run.report.recipeIdentity,
          status: status as never,
          allocatedWorkUnits: validationLimit,
          consumedWorkUnits: run.budget.used - validationStart,
          diagnosticCodes: [code],
          reusedCheckpoints: [],
        });
      }
    }
    report = structuredClone(run.finish(status as never));
  }
  if (status === "success" && plan) {
    const before = budget.used,
      a = await assembleDungeonDocument(context, plan, {
        documentName: "benchmark",
        clock: () => integratedTime,
        budget,
        onProgress,
      });
    status =
      a.status === "success"
        ? "success"
        : a.status === "budget-exceeded"
          ? "budget-exceeded"
          : a.status === "cancelled"
            ? "cancelled"
            : "validation-failed";
    const assemblyStatus =
      a.status === "success" || a.failedStage === "document-validation"
        ? "success"
        : status;
    report.stages.push({
      stage: "document-assembly",
      attemptPath: plan.selectedAttempts,
      inputIdentity: plan.recipeIdentity,
      status: assemblyStatus as never,
      allocatedWorkUnits: budget.limit - before,
      consumedWorkUnits: a.phaseWork.assembly,
      diagnosticCodes: [],
      reusedCheckpoints: [],
    });
    if (a.status === "success" || a.failedStage === "document-validation")
      report.stages.push({
        stage: "document-validation",
        attemptPath: plan.selectedAttempts,
        inputIdentity: plan.recipeIdentity,
        status: status as never,
        allocatedWorkUnits: budget.limit - before - a.phaseWork.assembly,
        consumedWorkUnits: a.phaseWork.validation,
        diagnosticCodes:
          a.status === "success" ? [] : a.diagnostics.map((d) => d.code),
        reusedCheckpoints: [],
      });
    if (a.status === "success") document = a.document;
    else report.diagnostics.push(...a.diagnostics);
  }
  const row = {
    label,
    seed,
    status,
    inputFingerprint: context.recipe.inputFingerprint.value,
    prepareMs,
    milliseconds: performance.now() - start,
    totalMilliseconds: performance.now() - totalStart,
    stageTimes,
    workUnits: budget.used,
    totalWorkBudget: budget.limit,
    retries: report.retries,
    checkpointReuseCount: report.checkpointReuseCount,
    stages: report.stages.map((s) => ({
      stage: s.stage,
      status: s.status,
      work: s.consumedWorkUnits,
      codes: s.diagnosticCodes,
    })),
    terminalCodes: report.diagnostics
      .filter((d) => d.severity === "error")
      .map((d) => d.code),
    integratedValidationSucceeded: validationSucceeded,
    documentAssembled: !!document,
    statistics: status === "success" ? plan?.statistics : null,
    selectedAttempts: status === "success" ? plan?.selectedAttempts : null,
    planBytes: plan ? Buffer.byteLength(canonicalSerialize(plan)) : null,
    documentBytes: document
      ? Buffer.byteLength(JSON.stringify(document))
      : null,
    recipeBytes: Buffer.byteLength(canonicalSerialize(context.recipe)),
    heapUsed: process.memoryUsage().heapUsed,
    processPeakRssBytes: process.resourceUsage().maxRSS * 1024,
  };
  results.push(row);
  return row;
}
const policies: [string, PipelinePolicy | undefined][] = [
  [
    "A-single-pass",
    {
      ...DEFAULT_PIPELINE_POLICY,
      id: "comparison-single",
      localBudgets: false,
      retryMode: "none",
    },
  ],
  [
    "B-routing-retry",
    {
      ...DEFAULT_PIPELINE_POLICY,
      id: "comparison-routing",
      localBudgets: false,
      retryMode: "routing",
    },
  ],
  [
    "C-placement-retry",
    {
      ...DEFAULT_PIPELINE_POLICY,
      id: "comparison-placement",
      localBudgets: false,
      retryMode: "placement",
    },
  ],
  [
    "D-hierarchical",
    {
      ...DEFAULT_PIPELINE_POLICY,
      id: "comparison-hierarchical",
      localBudgets: false,
    },
  ],
  ["E-budgeted", undefined],
];
for (const [label, policy] of policies) {
  for (let n = 0; n < 100; n++)
    await measure(label, corpusInput(), `placement-corpus-${n}`, policy);
  process.stderr.write(
    `${label}: ${results.filter((r) => r.label === label && r.status === "success").length}/100\n`,
  );
}
for (const factor of [0.5, 1, 2, 4]) {
  for (let n = 0; n < 20; n++) {
    const i = corpusInput();
    i.profileSnapshot.limits.maxTotalWorkUnits = Math.floor(500000 * factor);
    await measure(`budget-${factor}`, i, `placement-corpus-${n}`);
  }
  process.stderr.write(`budget-${factor}: measured\n`);
}
for (const preference of ["compact", "balanced", "spread-out"] as const)
  for (let n = 0; n < 10; n++) {
    const i = corpusInput();
    i.profileSnapshot.placement.placementPreference = preference;
    await measure(`placement-${preference}`, i, `placement-corpus-${n}`);
  }
for (const style of [
  "linear",
  "branching",
  "loop-rich",
  "hub-and-spoke",
  "mixed",
] as const)
  for (let n = 0; n < 10; n++) {
    const i = corpusInput();
    i.profileSnapshot.topology.style = style;
    await measure(`topology-${style}`, i, `placement-corpus-${n}`);
  }
for (const merge of [false, true])
  for (let n = 0; n < 10; n++) {
    const i = corpusInput();
    i.profileSnapshot.routing.allowCorridorMerging = merge;
    await measure(`merging-${merge}`, i, `placement-corpus-${n}`);
  }
for (const n of [1, 8, 32, 96, 200])
  for (let trial = 0; trial < 2; trial++) {
    const i = compositionFixture(),
      p = i.profileSnapshot;
    enableFactionInput(i, Math.min(4, n));
    enableEncounterInput(i);
    i.pieces = [compositionPiece("city-room", 2, 2, 8)];
    for (const t of i.roomThemes) t.pieceSelection.mode = "all";
    p.scale.roomCount = { min: n, max: n };
    p.scale.maxMapWidthCells = 512;
    p.scale.maxMapHeightCells = 512;
    p.topology.style = "linear";
    p.topology.additionalConnectionCount = { min: 0, max: 0 };
    p.limits.maxTotalWorkUnits = 10000000;
    await measure(`size-${n}`, i, `city-${n}-${trial}`);
    process.stderr.write(`size-${n}-${trial}: measured\n`);
  }
const dense = corpusInput();
dense.profileSnapshot.scale.maxMapWidthCells = 8;
dense.profileSnapshot.scale.maxMapHeightCells = 8;
await measure("dense", dense, "dense");
const impossible = corpusInput();
impossible.profileSnapshot.routing.maxCorridorLengthCells = 1;
await measure("tight-routing", impossible, "tight");
const summary = Object.fromEntries(
  [...new Set(results.map((r) => r.label as string))].map((label) => {
    const r = results.filter((x) => x.label === label),
      times = r.map((x) => x.totalMilliseconds as number).sort((a, b) => a - b),
      mean = (key: string) =>
        r.reduce((n, x) => n + (x[key] as number), 0) / r.length;
    return [
      label,
      {
        cases: r.length,
        success: r.filter((x) => x.status === "success").length,
        statuses: r.reduce(
          (a, x) => ({
            ...a,
            [x.status as string]: (a[x.status as string] ?? 0) + 1,
          }),
          {} as Record<string, number>,
        ),
        meanWork: mean("workUnits"),
        meanMs: mean("totalMilliseconds"),
        medianMs: times[Math.floor(times.length / 2)],
        p95Ms: times[Math.floor((times.length - 1) * 0.95)],
        maxMs: times.at(-1),
        checkpointReuse: r.reduce(
          (n, x) => n + (x.checkpointReuseCount as number),
          0,
        ),
      },
    ];
  }),
);
const baseline = results.filter((r) => r.label === "A-single-pass"),
  integrated = results.filter((r) => r.label === "E-budgeted"),
  changes = baseline.map((a) => {
    const b = integrated.find((x) => x.seed === a.seed)!;
    return {
      seed: a.seed,
      baseline: a.status,
      integrated: b.status,
      retryTargets: (b.retries as { retryStage: string }[]).map(
        (x) => x.retryStage,
      ),
      extraWork: (b.workUnits as number) - (a.workUnits as number),
    };
  });
process.stdout.write(
  JSON.stringify(
    {
      schemaVersion: "1.0.0",
      generatorVersion: "integrated-dungeon-generation-v1",
      retryVersion: "integrated-retry-v1",
      budgetVersion: "integrated-budget-v1",
      environment: {
        node: process.version,
        os: release(),
        platform: process.platform,
        arch: process.arch,
        cpu: cpus()[0]?.model,
        logicalCpus: cpus().length,
        memoryBytes: totalmem(),
      },
      notes: {
        baseline:
          "Same master stage generators and versions, Snapshot/hard constraints, seed strings and one shared total Work budget. A-D comparison policies are internal benchmark seams, not public Recipe options.",
        timing:
          "Repository excluded. Recipe/Context preparation separated; total includes preparation. Stage transition timing includes orchestration overhead; final validation and assembly use their actual boundaries. No clocks in Domain.",
        memory:
          "Cumulative process maxRSS in bytes; heapUsed includes GC, no isolated per-stage peak claim.",
        sampling:
          "A-E each 100 fixed seeds; budget sensitivity 20 fixed seeds; placement/topology/merging 10 each; scale 2 trials each. No hard constraints are relaxed to improve success rates.",
      },
      summary,
      changes,
      results,
    },
    null,
    2,
  ) + "\n",
);
