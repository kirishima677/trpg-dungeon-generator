import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  scenarioFixture,
  ruinedCastleInput,
  completeScenarioPipeline,
} from "../tests/fixtures/scenarioFixture";
import {
  enableFactionInput,
  factionPipeline,
} from "../tests/fixtures/factionGenerationFixture";
import { enableEncounterInput } from "../tests/fixtures/encounterGenerationFixture";
import { sampleCompositionFixture } from "../tests/fixtures/compositionFixture";
import { generateFactionTerritories } from "../src/model/generation/factions";
import { generateEncountersAndEntities } from "../src/model/generation/encounters";
import {
  composeScenario,
  validateScenarioPlan,
  buildGmScenarioProjection,
  buildPlayerBriefingProjection,
  renderGmScenarioMarkdown,
  renderPlayerBriefingMarkdown,
} from "../src/model/generation/scenario";
import { prepareScenarioModel } from "../src/model/generation/scenario/model";
import { ScenarioRun } from "../src/model/generation/scenario/runtime";
import {
  SCENARIO_TEMPLATES,
  resolveObjectiveCandidates,
} from "../src/model/generation/scenario/templates";
import { buildScenarioDraft } from "../src/model/generation/scenario/composer";
import { finalizeScenarioPlan } from "../src/model/generation/scenario/plan";
import { validateScenarioUsingModel } from "../src/model/generation/scenario/validation";
import { canonicalSerialize } from "../src/model/generation/canonical";
import { createGenerationWorkBudget } from "../src/model/generation/workBudget";
import { normalDistances } from "../src/model/generation/scenario/model";
type Input = Awaited<ReturnType<typeof scenarioFixture>>;
const observations: unknown[] = [];
async function measure(
  label: string,
  x: Input,
  upstreamMilliseconds: number | null = null,
) {
  const before = process.memoryUsage(),
    start = performance.now(),
    s = await composeScenario(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
      x.factions,
      x.contents,
    ),
    milliseconds = performance.now() - start;
  const vs = performance.now(),
    v =
      s.status === "success"
        ? await validateScenarioPlan(
            x.context,
            x.composition,
            x.graph,
            x.placement,
            x.corridors,
            x.factions,
            x.contents,
            s.plan,
          )
        : undefined,
    validationMilliseconds = performance.now() - vs;
  if (v) assert.equal(v.valid, true, JSON.stringify(v));
  let projectionMilliseconds: number | null = null,
    renderMilliseconds: number | null = null,
    gmBytes: number | null = null,
    playerBytes: number | null = null;
  if (s.status === "success") {
    let t = performance.now();
    const gm = buildGmScenarioProjection(
        x.context,
        s.plan,
        x.contents,
        x.factions,
      ),
      player = buildPlayerBriefingProjection(s.plan, x.contents);
    projectionMilliseconds = performance.now() - t;
    t = performance.now();
    gmBytes = Buffer.byteLength(renderGmScenarioMarkdown(gm));
    playerBytes = Buffer.byteLength(renderPlayerBriefingMarkdown(player));
    renderMilliseconds = performance.now() - t;
  }
  observations.push({
    label,
    status: s.status,
    milliseconds,
    upstreamMilliseconds,
    validationMilliseconds: v ? validationMilliseconds : null,
    projectionMilliseconds,
    renderMilliseconds,
    metrics: s.metrics,
    selectedTemplateId:
      s.status === "success" ? s.plan.selectedTemplateId : null,
    statistics: s.status === "success" ? s.plan.statistics : null,
    feasibility:
      s.status === "success" ? s.plan.constraintEvaluation.feasibility : null,
    planBytes:
      s.status === "success"
        ? Buffer.byteLength(canonicalSerialize(s.plan))
        : null,
    gmBytes,
    playerBytes,
    heapDelta: process.memoryUsage().heapUsed - before.heapUsed,
    processPeakRssBytes: process.resourceUsage().maxRSS * 1024,
    diagnostics: s.diagnostics.map((d) => d.code),
  });
  return s;
}
for (const [label, n, f] of [
  ["minimum", 1, 1],
  ["small", 8, 2],
  ["medium", 32, 4],
  ["large", 96, 8],
  ["upper", 200, 50],
] as const)
  for (let trial = 0; trial < 3; trial++) {
    const start = performance.now(),
      x = await scenarioFixture(
        n,
        (i) => {
          enableFactionInput(i, f);
          i.profileSnapshot.limits.maxTotalWorkUnits = 10000000;
        },
        `scenario-benchmark-${label}-${trial}`,
      );
    await measure(`${label}-${trial}`, x, performance.now() - start);
  }
const counts = {
    seeds: 100,
    composition: 0,
    graph: 0,
    placement: 0,
    routing: 0,
    faction: 0,
    encounter: 0,
    scenario: 0,
    validated: 0,
    markdown: 0,
    fallback: 0,
    templates: {} as Record<string, number>,
    failures: {} as Record<string, number>,
  },
  input = sampleCompositionFixture();
enableFactionInput(input, 2);
enableEncounterInput(input);
input.profileSnapshot.scale.maxMapWidthCells = 64;
input.profileSnapshot.scale.maxMapHeightCells = 64;
input.profileSnapshot.limits.maxTotalWorkUnits = 500000;
for (let seed = 0; seed < 100; seed++) {
  const t = performance.now(),
    x = await factionPipeline(input, `placement-corpus-${seed}`),
    stages = ["composition", "graph", "placement", "routing"];
  for (const [index, stage] of stages.entries())
    if (x.stage === "complete" || stages.indexOf(x.stage) > index)
      counts[stage as "composition"]++;
  if (x.stage !== "complete") {
    const k = `${x.stage}:${x.status}`;
    counts.failures[k] = (counts.failures[k] ?? 0) + 1;
    continue;
  }
  const f = await generateFactionTerritories(
    x.context,
    x.composition,
    x.graph,
    x.placement,
    x.corridors,
  );
  if (f.status !== "success") {
    const k = `faction:${f.status}`;
    counts.failures[k] = (counts.failures[k] ?? 0) + 1;
    continue;
  }
  counts.faction++;
  const e = await generateEncountersAndEntities(
    x.context,
    x.composition,
    x.graph,
    x.placement,
    x.corridors,
    f.plan,
  );
  if (e.status !== "success") {
    const k = `encounter:${e.status}`;
    counts.failures[k] = (counts.failures[k] ?? 0) + 1;
    continue;
  }
  counts.encounter++;
  const s = await measure(
    `corpus-${seed}`,
    { ...x, factions: f.plan, contents: e.plan },
    performance.now() - t,
  );
  if (s.status === "success") {
    counts.scenario++;
    counts.validated++;
    counts.markdown++;
    counts.templates[s.plan.selectedTemplateId] =
      (counts.templates[s.plan.selectedTemplateId] ?? 0) + 1;
    if (s.plan.selectedTemplateId === "exploration") counts.fallback++;
  } else {
    const k = `scenario:${s.status}`;
    counts.failures[k] = (counts.failures[k] ?? 0) + 1;
  }
}
const castle = await completeScenarioPipeline(
  await ruinedCastleInput(),
  "castle-5",
);
assert.equal(castle.stage, "complete");
if (castle.stage !== "complete") throw Error();
// Valid, explicitly pinned hostile Relation enables intervention comparison, without inventing it in Composer.
const { prepareFactionModel } = await import(
    "../src/model/generation/factions/model"
  ),
  { FactionRun } = await import("../src/model/generation/factions/runtime"),
  { finalizeFactionPlan } = await import(
    "../src/model/generation/factions/plan"
  );
const fr = new FactionRun(castle.context),
  fm = await prepareFactionModel(
    castle.context,
    castle.composition,
    castle.graph,
    castle.placement,
    castle.corridors,
    fr,
  ),
  fs = castle.factions.factions,
  fp = finalizeFactionPlan(
    fm,
    fs,
    [
      {
        sourceFactionKey: fs[0].key,
        targetFactionKey: fs[1].key,
        relation: "hostile",
      },
    ],
    castle.factions.roomControls,
    0,
    fr,
  ),
  ep = await generateEncountersAndEntities(
    castle.context,
    castle.composition,
    castle.graph,
    castle.placement,
    castle.corridors,
    fp,
  );
assert.equal(ep.status, "success");
if (ep.status !== "success") throw Error();
const templateInput = { ...castle, factions: fp, contents: ep.plan },
  templateComparisons: unknown[] = [];
for (const t of SCENARIO_TEMPLATES) {
  const run = new ScenarioRun(templateInput.context),
    m = await prepareScenarioModel(
      templateInput.context,
      templateInput.composition,
      templateInput.graph,
      templateInput.placement,
      templateInput.corridors,
      templateInput.factions,
      templateInput.contents,
      run,
    ),
    start = performance.now(),
    candidates = resolveObjectiveCandidates(m, t, run);
  if (!candidates.length || t.weight === 0) {
    templateComparisons.push({
      template: t.id,
      weight: t.weight,
      candidates: candidates.length,
      status: "ineligible",
      reason: t.restriction ?? "no matching facts",
    });
    continue;
  }
  const c = candidates[0],
    draft = buildScenarioDraft(m, c, c.roomKey, [], run),
    plan = finalizeScenarioPlan(m, draft, 0, run),
    issue = validateScenarioUsingModel(m, plan, run);
  assert.equal(issue, undefined, JSON.stringify(issue));
  templateComparisons.push({
    template: t.id,
    weight: t.weight,
    candidates: candidates.length,
    status: "valid",
    milliseconds: performance.now() - start,
    workUnits: run.metrics.workUnits,
    upstreamValidationUnits: run.metrics.upstreamValidationUnits,
    statistics: plan.statistics,
    feasibility: plan.constraintEvaluation.feasibility,
  });
}
const micro = await scenarioFixture(32, (i) => {
    enableFactionInput(i, 4);
    i.profileSnapshot.limits.maxTotalWorkUnits = 10000000;
  }),
  run = new ScenarioRun(micro.context),
  phaseMilliseconds: Record<string, number> = {};
async function timed<T>(label: string, fn: () => T | Promise<T>) {
  const s = performance.now(),
    v = await fn();
  phaseMilliseconds[label] = performance.now() - s;
  return v;
}
const model = await timed("upstreamValidationAndFactIndex", () =>
    prepareScenarioModel(
      micro.context,
      micro.composition,
      micro.graph,
      micro.placement,
      micro.corridors,
      micro.factions,
      micro.contents,
      run,
    ),
  ),
  candidates = await timed("objectiveTargets", () =>
    resolveObjectiveCandidates(
      model,
      SCENARIO_TEMPLATES.find((t) => t.id === "retrieval")!,
      run,
    ),
  ),
  c = candidates[0];
await timed("normalReachability", () => normalDistances(model, c.roomKey, run));
const draft = await timed("objectivesCluesAndNarrative", () =>
    buildScenarioDraft(model, c, c.roomKey, [], run),
  ),
  plan = await timed("progressionGuidesAndStatistics", () =>
    finalizeScenarioPlan(model, draft, 0, run),
  );
assert.equal(
  await timed("finalValidatorWithoutUpstream", () =>
    validateScenarioUsingModel(model, plan, run),
  ),
  undefined,
);
const gm = await timed("projection", () =>
  buildGmScenarioProjection(
    micro.context,
    plan,
    micro.contents,
    micro.factions,
  ),
);
await timed("markdown", () => renderGmScenarioMarkdown(gm));
const abnormal = await scenarioFixture(4),
  budgetResult = await composeScenario(
    abnormal.context,
    abnormal.composition,
    abnormal.graph,
    abnormal.placement,
    abnormal.corridors,
    abnormal.factions,
    abnormal.contents,
    { budget: createGenerationWorkBudget(100) },
  );
process.stdout.write(
  JSON.stringify(
    {
      schemaVersion: "1.0.0",
      scenarioGenerationVersion: "scenario-generation-v1",
      runtime: {
        node: process.version,
        platform: process.platform,
        arch: process.arch,
      },
      notes: {
        pinned:
          "Validated feasible line layouts isolate Scenario from upstream Routing failures. Size cases use existing Profile Work limit 10,000,000; fixed corpus uses 500,000.",
        corpus:
          "Exactly the Phase 3-08 fixed-corpus input and seed strings; Scenario adds no Snapshot options. The corpus Template is Faction-independent; richer Role/Entity facts are in other fixtures.",
        timing:
          "upstreamMilliseconds covers previous stages; add milliseconds for full pipeline. Local wall times are observations, not guarantees. Micro subphases are grouped at real function boundaries; individual Clue/Guide/condition times are unmeasured.",
        templateComparison:
          "Public registry and pure draft/validator boundaries on one valid castle fixture with explicitly pinned hostile Relation; this is not a new public option that changes Recipe semantics.",
        memory:
          "maxRSS KiB converted to bytes is cumulative process peak, not isolated per-case peak. Heap deltas include GC.",
        disabledTemplates:
          "Rescue and Escort have no existing captive/escort-state contract and remain excluded with weight zero. No LLM, new persistent config or game engine.",
      },
      counts,
      templateComparisons,
      phaseMilliseconds,
      abnormal: {
        status: budgetResult.status,
        metrics: budgetResult.metrics,
        diagnostics: budgetResult.diagnostics.map((d) => d.code),
      },
      observations,
    },
    null,
    2,
  ),
);
