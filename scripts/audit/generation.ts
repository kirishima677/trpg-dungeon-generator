import { performance } from "node:perf_hooks";
import { existsSync, readFileSync } from "node:fs";
import {
  argument,
  resolve,
  root,
  out,
  sha,
  write,
  stamp,
  target,
  git,
} from "./common";
import {
  sampleCompositionFixture,
  compositionFixture,
  compositionPiece,
} from "../../tests/fixtures/compositionFixture";
import { enableFactionInput } from "../../tests/fixtures/factionGenerationFixture";
import { enableEncounterInput } from "../../tests/fixtures/encounterGenerationFixture";
import {
  integratedContext,
  integratedTime,
} from "../../tests/fixtures/integratedGenerationFixture";
import { generateDungeonCandidate } from "../../src/application/generation/generationService";
import { canonicalSerialize } from "../../src/model/generation/canonical";
function corpusInput() {
  const i = sampleCompositionFixture();
  enableFactionInput(i, 2);
  enableEncounterInput(i);
  i.profileSnapshot.scale.maxMapWidthCells = 64;
  i.profileSnapshot.scale.maxMapHeightCells = 64;
  i.profileSnapshot.limits.maxTotalWorkUnits = 500000;
  return i;
}
const changed = git([
  "diff",
  "--name-only",
  target,
  "--",
  "src",
  "tests/fixtures",
])
  .toString()
  .trim();
if (changed)
  throw new Error(
    "Working product/fixture tree differs from --ref: " + changed,
  );
const capture = process.argv.includes("--capture"),
  check = argument("--check");
if (!capture && !check)
  throw new Error(
    "Specify --capture explicitly, or --check <baseline>. This command never silently updates a golden file.",
  );
if (
  capture &&
  existsSync(resolve(out, "generation-baseline.json")) &&
  !process.argv.includes("--replace")
)
  throw new Error(
    "A baseline exists. Use --replace only for an intentional baseline update.",
  );
const rows: any[] = [],
  times: any[] = [];
async function run(
  input: ReturnType<typeof corpusInput>,
  seed: string,
  label: string,
) {
  const start = performance.now(),
    context = await integratedContext(input, seed),
    prepareMs = performance.now() - start,
    phases: Record<string, number> = {},
    stageStarts = new Map<string, number>(),
    stageMs: Record<string, number> = {};
  const result = await generateDungeonCandidate(context.recipe, {
    clock: () => integratedTime,
    idFactory: (kind, key) => `audit-${kind}-${sha(key).slice(0, 24)}`,
    documentName: "audit-baseline",
    onTiming: (phase, ms) => {
      phases[phase] = ms;
    },
    onProgress: (p) => {
      if (p.phase === "started") stageStarts.set(p.stage, performance.now());
      else if (["succeeded", "failed", "cancelled"].includes(p.phase)) {
        const s = stageStarts.get(p.stage);
        if (s !== undefined)
          stageMs[p.stage] = (stageMs[p.stage] ?? 0) + performance.now() - s;
        stageStarts.delete(p.stage);
      }
    },
  });
  const report =
    result.status === "success" ? result.candidate.report : result.report;
  const row: any = {
    label,
    seed,
    recipeIdentity: report.recipeIdentity,
    inputFingerprint: context.recipe.inputFingerprint.value,
    versions: {
      recipe: context.recipe.schemaVersion,
      generator: context.recipe.generatorVersion,
      random: context.recipe.randomVersion,
      integrated: report.generatorVersion,
      retry: report.retryVersion,
      budget: report.budgetVersion,
    },
    status: result.status,
    work: report.budget,
    stages: report.stages,
    retries: report.retries,
    reportHash: sha(canonicalSerialize(report)),
  };
  if (result.status === "success") {
    const c = result.candidate;
    Object.assign(row, {
      planHash: sha(canonicalSerialize(c.plan)),
      stageHashes: Object.fromEntries(
        Object.entries(c.plan.plans).map(([stage, plan]) => [
          stage,
          sha(canonicalSerialize(plan)),
        ]),
      ),
      selectedAttempts: c.plan.selectedAttempts,
      statistics: c.plan.statistics,
      markdownHashes: {
        gm: sha(c.scenarioDocuments.gmMarkdown),
        player: sha(c.scenarioDocuments.playerMarkdown),
      },
      normalizedDocumentHash: sha(canonicalSerialize(c.document)),
    });
  } else
    row.terminalCodes = report.diagnostics
      .filter((d) => d.severity === "error")
      .map((d) => d.code);
  rows.push(row);
  times.push({
    label,
    seed,
    status: result.status,
    requestedRooms: context.settings.scale.roomCount,
    prepareMs,
    phases,
    stageMs,
    totalMs: performance.now() - start,
    work: report.budget.used,
    retries: report.retries.length,
    processHeapUsed: process.memoryUsage().heapUsed,
  });
}
for (let n = 0; n < 100; n++) {
  await run(corpusInput(), `placement-corpus-${n}`, "phase3-10-fixed100");
  if (n % 20 === 19) process.stderr.write(`golden ${n + 1}/100\n`);
}
for (const n of [1, 8, 32, 96, 200]) {
  const input = compositionFixture(),
    p = input.profileSnapshot;
  enableFactionInput(input, Math.min(4, n));
  enableEncounterInput(input);
  input.pieces = [compositionPiece("city-room", 2, 2, 8)];
  for (const t of input.roomThemes) t.pieceSelection.mode = "all";
  p.scale.roomCount = { min: n, max: n };
  p.scale.maxMapWidthCells = 512;
  p.scale.maxMapHeightCells = 512;
  p.topology.style = "linear";
  p.topology.additionalConnectionCount = { min: 0, max: 0 };
  p.limits.maxTotalWorkUnits = 10000000;
  await run(input, `city-${n}-0`, `size-${n}`);
  process.stderr.write(`size ${n}: ${rows.at(-1).status}\n`);
}
const result = {
  ...stamp(),
  source:
    "working product and fixtures verified equal to the recorded commit; audit-only deterministic factories",
  normalization: {
    inputs:
      "Existing Phase 3-10 benchmark corpus and seeds; fixed representative size seeds",
    document:
      "Injected stable kind/key hash IDs and fixture ISO clock; no production stream/order/budget changes",
    excluded:
      "Wall clock, heap, Worker/OS timings are in generation-performance.json only",
    hash: "sha256 over existing generation-canonical-v1 serialization; Markdown hashes over exact UTF-8 text",
  },
  summary: {
    cases: rows.length,
    success: rows.filter((r) => r.status === "success").length,
    fixed100Success: rows.filter(
      (r) => r.label === "phase3-10-fixed100" && r.status === "success",
    ).length,
    fixed100Failure: rows.filter(
      (r) => r.label === "phase3-10-fixed100" && r.status !== "success",
    ).length,
  },
  cases: rows,
  fingerprint: sha(canonicalSerialize(rows)),
};
if (capture) write("generation-baseline.json", result);
else {
  const expected = JSON.parse(readFileSync(resolve(root, check!), "utf8")),
    differences = rows.flatMap((row, i) =>
      canonicalSerialize(row) === canonicalSerialize(expected.cases[i])
        ? []
        : [
            {
              seed: row.seed,
              expectedStatus: expected.cases[i]?.status,
              actualStatus: row.status,
              changedFields: Object.keys(row).filter(
                (k) =>
                  canonicalSerialize(row[k] ?? null) !==
                  canonicalSerialize(expected.cases[i]?.[k] ?? null),
              ),
            },
          ],
    );
  if (expected.cases.length !== rows.length)
    differences.push({
      seed: "<case-count>",
      expectedStatus: String(expected.cases.length),
      actualStatus: String(rows.length),
      changedFields: ["cases"],
    });
  write("generation-comparison.json", {
    ...stamp(),
    source: "independent execution of the verified working product and fixtures against captured deterministic hashes",
    expectedFingerprint: expected.fingerprint,
    actualFingerprint: result.fingerprint,
    equal: !differences.length && expected.fingerprint === result.fingerprint,
    differences,
  });
  if (differences.length || expected.fingerprint !== result.fingerprint)
    process.exitCode = 1;
}
write("generation-performance.json", {
  ...stamp(),
  source: "working product and fixtures verified equal to the recorded commit; single-process wall-clock observations",
  conditions: {
    runs: 1,
    warmup: 0,
    parallelJobs: 1,
    heapMeasurement:
      "observed process heap, no forced GC; not a retained-memory measurement",
    stageTiming: "progress boundary wall time, repeated stage attempts summed",
  },
  cases: times,
});
process.stdout.write(
  JSON.stringify({ summary: result.summary, fingerprint: result.fingerprint }) +
    "\n",
);
