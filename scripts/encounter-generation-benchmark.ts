import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  encounterLineFixture,
  enableEncounterInput,
  generationEncounter,
  generationEntry,
  generationRole,
  generationContent,
} from "../tests/fixtures/encounterGenerationFixture";
import {
  enableFactionInput,
  factionPipeline,
} from "../tests/fixtures/factionGenerationFixture";
import { sampleCompositionFixture } from "../tests/fixtures/compositionFixture";
import { generateFactionTerritories } from "../src/model/generation/factions";
import {
  generateEncountersAndEntities,
  validateEncounterEntityPlan,
} from "../src/model/generation/encounters";
import { prepareEncounterModel } from "../src/model/generation/encounters/model";
import { EncounterRun } from "../src/model/generation/encounters/runtime";
import {
  EncounterSearchState,
  generateRequiredEntities,
  generateEncounterEntities,
  generateOptionalContents,
} from "../src/model/generation/encounters/search";
import { finalizeEncounterEntityPlan } from "../src/model/generation/encounters/plan";
import { validateEncounterEntitiesUsingModel } from "../src/model/generation/encounters/validation";
import { canonicalSerialize } from "../src/model/generation/canonical";
import type { GenerationInputSnapshot } from "../src/model/generation/snapshot";
type Input = Awaited<ReturnType<typeof encounterLineFixture>>;
const observations: unknown[] = [];
async function measure(
  label: string,
  x: Input,
  upstreamMilliseconds: number | null = null,
) {
  const before = process.memoryUsage(),
    start = performance.now(),
    r = await generateEncountersAndEntities(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
      x.factions,
    ),
    milliseconds = performance.now() - start,
    validationStart = performance.now(),
    validation =
      r.status === "success"
        ? await validateEncounterEntityPlan(
            x.context,
            x.composition,
            x.graph,
            x.placement,
            x.corridors,
            x.factions,
            r.plan,
          )
        : undefined,
    validationMilliseconds = performance.now() - validationStart;
  if (validation)
    assert.equal(validation.valid, true, JSON.stringify(validation));
  const after = process.memoryUsage();
  observations.push({
    label,
    status: r.status,
    milliseconds,
    upstreamMilliseconds,
    validationMilliseconds: validation ? validationMilliseconds : null,
    metrics: r.metrics,
    planBytes:
      r.status === "success"
        ? Buffer.byteLength(canonicalSerialize(r.plan))
        : null,
    statistics: r.status === "success" ? r.plan.statistics : null,
    skips:
      r.status === "success"
        ? {
            noTemplate: r.plan.encounterDecisions.filter(
              (d) => d.status === "no-template",
            ).length,
            capacityEncounters: r.plan.encounterDecisions.filter(
              (d) => d.status === "capacity",
            ).length,
            optionalCapacity: r.plan.optionalDecisions.filter(
              (d) => d.status === "capacity",
            ).length,
            optionalEntries: r.plan.skippedEntries.length,
          }
        : null,
    heapDelta: after.heapUsed - before.heapUsed,
    processPeakRssBytes: process.resourceUsage().maxRSS * 1024,
    diagnostics: r.diagnostics.map((d) => d.code),
  });
  return r;
}
function representative(
  i: GenerationInputSnapshot,
  factions: number,
  catalog = 7,
  templates = 1,
  roles = 1,
) {
  enableFactionInput(i, factions);
  enableEncounterInput(i);
  i.profileSnapshot.limits.maxTotalWorkUnits = 10000000;
  for (let c = i.contents.length; c < catalog; c++)
    i.contents.push(generationContent(c % 2 ? "monster" : "npc", `extra-${c}`));
  i.encounters = Array.from({ length: templates }, (_, n) => {
    const t = generationEncounter(`template-${n}`);
    t.factionRoles = Array.from({ length: roles }, (_, r) =>
      generationRole(`role-${r}`, r === 0 ? "room-controller" : "any-faction"),
    );
    t.entries = t.factionRoles.map((r, index) => ({
      ...generationEntry(`entry-${index}`, index % 2 ? "npc" : "monster"),
      factionRoleId: r.id,
    }));
    t.entries.push(generationEntry("optional-loot", "treasure", false));
    return t;
  });
  i.profileSnapshot.contents.generateOptionalContents = true;
  for (const [kind, rule] of Object.entries(
    i.profileSnapshot.contents.optionalContentsByKind,
  )) {
    rule.enabled = kind === "treasure";
    rule.chancePerRoom = 1;
  }
}
for (const [label, n, f, c, t, r] of [
  ["small", 8, 2, 7, 1, 1],
  ["medium", 32, 4, 32, 4, 2],
  ["large", 96, 8, 64, 8, 2],
  ["upper", 200, 50, 7, 1, 1],
  ["catalog-stress", 32, 4, 256, 32, 3],
] as const)
  for (let trial = 0; trial < 3; trial++) {
    const start = performance.now(),
      x = await encounterLineFixture(
        n,
        (i) => representative(i, f, c, t, r),
        `benchmark-${label}-${trial}`,
      );
    await measure(`${label}-${trial}`, x, performance.now() - start);
  }
const probability = {
  trials: 64,
  encounter: {} as Record<
    string,
    { selected: number; generated: number; rooms: number }
  >,
  optional: {} as Record<
    string,
    { selected: number; groups: number; rooms: number }
  >,
  templateWeights: {} as Record<string, number>,
  contentWeights: {} as Record<string, number>,
};
for (const rate of [0, 0.25, 0.75, 1]) {
  let selected = 0,
    generated = 0,
    optionalSelected = 0,
    groups = 0;
  for (let seed = 0; seed < 64; seed++) {
    const x = await encounterLineFixture(
        1,
        (i) => {
          i.profileSnapshot.encounters.roomEncounterChance = rate;
          i.profileSnapshot.contents.generateOptionalContents = true;
          for (const [kind, rule] of Object.entries(
            i.profileSnapshot.contents.optionalContentsByKind,
          )) {
            rule.enabled = kind === "npc";
            rule.chancePerRoom = rate;
          }
        },
        `probability-${seed}`,
      ),
      r = await generateEncountersAndEntities(
        x.context,
        x.composition,
        x.graph,
        x.placement,
        x.corridors,
        x.factions,
      );
    assert.equal(r.status, "success");
    if (r.status !== "success") throw Error();
    selected += r.plan.statistics.chanceSelectedRoomCount;
    generated += r.plan.encounters.length;
    optionalSelected += r.plan.optionalDecisions.filter(
      (d) => d.chanceSelected,
    ).length;
    groups += r.plan.statistics.optionalEntityGroupCount;
  }
  probability.encounter[rate] = { selected, generated, rooms: 64 };
  probability.optional[rate] = {
    selected: optionalSelected,
    groups,
    rooms: 64,
  };
}
for (const [a, b] of [
  [1, 1],
  [20, 1],
  [1, 20],
]) {
  const counts = { a: 0, b: 0 };
  for (let seed = 0; seed < 64; seed++) {
    const x = await encounterLineFixture(
        1,
        (i) => {
          i.encounters = [generationEncounter("a"), generationEncounter("b")];
          i.profileSnapshot.encounters.encounterWeights = [
            { definitionId: "a", weight: a },
            { definitionId: "b", weight: b },
          ];
        },
        `weight-${seed}`,
      ),
      r = await generateEncountersAndEntities(
        x.context,
        x.composition,
        x.graph,
        x.placement,
        x.corridors,
        x.factions,
      );
    assert.equal(r.status, "success");
    if (r.status !== "success") throw Error();
    counts[r.plan.encounters[0].encounterTemplateId as "a"]++;
  }
  probability.templateWeights[`${a}:${b}:a`] = counts.a;
  probability.templateWeights[`${a}:${b}:b`] = counts.b;
}
for (const [a, b] of [
  [1, 1],
  [20, 1],
  [1, 20],
]) {
  const counts = { a: 0, b: 0 };
  for (let seed = 0; seed < 64; seed++) {
    const x = await encounterLineFixture(
        1,
        (i) => {
          i.profileSnapshot.encounters.enabled = false;
          i.contents.push(
            generationContent("monster", "a"),
            generationContent("monster", "b"),
          );
          i.profileSnapshot.contents.generateOptionalContents = true;
          for (const [kind, rule] of Object.entries(
            i.profileSnapshot.contents.optionalContentsByKind,
          )) {
            rule.enabled = kind === "monster";
            rule.chancePerRoom = 1;
          }
          i.profileSnapshot.contents.contentWeights = [
            { definitionId: "a", weight: a },
            { definitionId: "b", weight: b },
            { definitionId: "content-monster", weight: 0 },
          ];
        },
        `content-weight-${seed}`,
      ),
      r = await generateEncountersAndEntities(
        x.context,
        x.composition,
        x.graph,
        x.placement,
        x.corridors,
        x.factions,
      );
    assert.equal(r.status, "success");
    if (r.status !== "success") throw Error();
    counts[r.plan.entities[0].contentDefinitionId as "a"]++;
  }
  probability.contentWeights[`${a}:${b}:a`] = counts.a;
  probability.contentWeights[`${a}:${b}:b`] = counts.b;
}
for (const mode of [
  "no-faction",
  "single",
  "unknown",
  "friendly",
  "hostile",
  "contested",
  "unclaimed",
] as const) {
  const x = await encounterLineFixture(6, (i) => {
    representative(i, mode === "single" ? 1 : 2);
    if (mode === "no-faction") i.profileSnapshot.factions.enabled = false;
    if (mode === "contested")
      i.profileSnapshot.factions.allowContestedRooms = true;
    if (mode === "unclaimed")
      i.profileSnapshot.factions.allowUnclaimedRooms = true;
    const t = i.encounters[0];
    t.factionRoles = [
      generationRole(
        "a",
        mode === "contested" ? "room-contender" : "any-faction",
      ),
    ];
    t.entries = [{ ...generationEntry(), factionRoleId: "a" }];
    if (mode === "friendly" || mode === "hostile" || mode === "unknown") {
      t.factionRoles.push(generationRole("b", "any-faction"));
      t.factionRelations = [
        {
          roleAId: "a",
          roleBId: "b",
          allowedRelations: [
            mode === "friendly"
              ? "friendly"
              : mode === "hostile"
                ? "hostile"
                : "unknown",
          ],
        },
      ];
    }
  });
  // Explicit structured Relation/control variants, independently re-finalized and validated by the generator.
  if (["friendly", "hostile", "contested", "unclaimed"].includes(mode)) {
    const { FactionRun } = await import(
      "../src/model/generation/factions/runtime"
    );
    const { prepareFactionModel } = await import(
      "../src/model/generation/factions/model"
    );
    const { finalizeFactionPlan } = await import(
      "../src/model/generation/factions/plan"
    );
    const fr = new FactionRun(x.context),
      fm = await prepareFactionModel(
        x.context,
        x.composition,
        x.graph,
        x.placement,
        x.corridors,
        fr,
      ),
      fs = x.factions.factions,
      seeds = new Set(fs.flatMap((f) => f.territorySeedRoomKeys)),
      room = x.factions.roomControls.find(
        (c) => !seeds.has(c.roomKey),
      )!.roomKey;
    x.factions = finalizeFactionPlan(
      fm,
      fs,
      mode === "friendly" || mode === "hostile"
        ? [
            {
              sourceFactionKey: fs[0].key,
              targetFactionKey: fs[1].key,
              relation: mode,
            },
          ]
        : [],
      x.factions.roomControls.map((c) =>
        c.roomKey !== room
          ? c
          : mode === "contested"
            ? {
                roomKey: room,
                status: "contested" as const,
                contenderFactionKeys: fs.map((f) => f.key),
              }
            : mode === "unclaimed"
              ? { roomKey: room, status: "unclaimed" as const }
              : c,
      ),
      0,
      fr,
    );
  }
  await measure(`faction-${mode}`, x);
}
const corpus = {
    seeds: 100,
    composition: 0,
    graph: 0,
    placement: 0,
    routing: 0,
    faction: 0,
    encounter: 0,
    validated: 0,
    failures: {} as Record<string, number>,
  },
  input = sampleCompositionFixture();
enableFactionInput(input, 2);
enableEncounterInput(input);
input.profileSnapshot.scale.maxMapWidthCells = 64;
input.profileSnapshot.scale.maxMapHeightCells = 64;
input.profileSnapshot.limits.maxTotalWorkUnits = 500000;
for (let seed = 0; seed < 100; seed++) {
  const start = performance.now(),
    x = await factionPipeline(input, `placement-corpus-${seed}`),
    stages = ["composition", "graph", "placement", "routing"];
  for (const [index, stage] of stages.entries())
    if (x.stage === "complete" || stages.indexOf(x.stage) > index)
      corpus[stage as "composition"]++;
  if (x.stage !== "complete") {
    const key = `${x.stage}:${x.status}`;
    corpus.failures[key] = (corpus.failures[key] ?? 0) + 1;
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
    const key = `faction:${f.status}`;
    corpus.failures[key] = (corpus.failures[key] ?? 0) + 1;
    continue;
  }
  corpus.faction++;
  const r = await measure(
    `corpus-${seed}`,
    { ...x, factions: f.plan },
    performance.now() - start,
  );
  if (r.status === "success") {
    corpus.encounter++;
    corpus.validated++;
  } else {
    const key = `encounter:${r.status}`;
    corpus.failures[key] = (corpus.failures[key] ?? 0) + 1;
  }
}
for (const mode of [
  "no-template",
  "attempt-limit",
  "role-limit",
  "group-cap",
] as const) {
  const x = await encounterLineFixture(3, (i) => {
    if (mode === "no-template") i.encounters = [];
    if (mode === "attempt-limit")
      i.profileSnapshot.limits.maxEncounterAttempts = 1;
    if (mode === "role-limit") {
      i.profileSnapshot.limits.maxBacktrackSteps = 1;
      i.encounters[0].factionRoles = [
        generationRole("a", "any-faction"),
        generationRole("b", "any-faction"),
      ];
      i.encounters[0].factionRelations = [
        { roleAId: "a", roleBId: "b", allowedRelations: ["hostile"] },
      ];
    }
    if (mode === "group-cap") i.profileSnapshot.limits.maxTotalEntities = 1;
  });
  await measure(`abnormal-${mode}`, x);
}
assert.equal(probability.encounter[0].generated, 0);
assert.equal(probability.encounter[1].generated, 64);
assert.ok(
  probability.encounter[0.25].generated < probability.encounter[0.75].generated,
);
assert.ok(
  probability.optional[0.25].groups < probability.optional[0.75].groups,
);
assert.ok(
  probability.templateWeights["20:1:a"] > probability.templateWeights["1:20:a"],
);
assert.ok(
  probability.contentWeights["20:1:a"] > probability.contentWeights["1:20:a"],
);
const micro = await encounterLineFixture(32, (i) =>
    representative(i, 4, 32, 4, 2),
  ),
  run = new EncounterRun(micro.context),
  phaseMilliseconds: Record<string, number> = {};
async function timed<T>(label: string, fn: () => T | Promise<T>) {
  const start = performance.now(),
    v = await fn();
  phaseMilliseconds[label] = performance.now() - start;
  return v;
}
const model = await timed("upstreamValidationAndRoomFacts", () =>
    prepareEncounterModel(
      micro.context,
      micro.composition,
      micro.graph,
      micro.placement,
      micro.corridors,
      micro.factions,
      run,
    ),
  ),
  state = new EncounterSearchState(model, run);
await timed("required", () => generateRequiredEntities(state));
await timed("encounterSelectionRolesContentsQuantity", () =>
  generateEncounterEntities(state, 0),
);
await timed("independentOptional", () => generateOptionalContents(state, 0));
const plan = await timed("statistics", () =>
  finalizeEncounterEntityPlan(
    model,
    state.encounters,
    state.entities,
    state.encounterDecisions,
    state.optionalDecisions,
    state.skippedEntries,
    0,
    run,
  ),
);
assert.equal(
  await timed("finalValidatorWithoutUpstream", () =>
    validateEncounterEntitiesUsingModel(model, plan, run),
  ),
  undefined,
);
const replay = await generateEncountersAndEntities(
  micro.context,
  micro.composition,
  micro.graph,
  micro.placement,
  micro.corridors,
  micro.factions,
);
assert.equal(replay.status, "success");
if (replay.status !== "success") throw Error();
assert.equal(canonicalSerialize(plan), canonicalSerialize(replay.plan));
process.stdout.write(
  JSON.stringify(
    {
      schemaVersion: "1.0.0",
      encounterGenerationVersion: "encounter-entity-generation-v1",
      runtime: {
        node: process.version,
        platform: process.platform,
        arch: process.arch,
      },
      notes: {
        pinned:
          "Validated feasible line layouts isolate this stage; all size cases use existing 10,000,000-unit limit, not a claim of arbitrary generated 200-room Routing success.",
        corpus:
          "Same 100 seed strings as earlier phases, with Encounter-enabled snapshot and new fingerprint. Each public stage has its own Profile budget unless an external shared budget is supplied.",
        timing:
          "upstreamMilliseconds includes previous stages; add milliseconds for pipeline time. Micro timings combine selection, Role, Content and Quantity. Individual Resolver/Role/Quantity/backtrack wall clocks are unmeasured.",
        memory:
          "maxRSS KiB converted to bytes is cumulative process peak, not per-case peak. Heap deltas include GC.",
        probability:
          "64 fixed seeds per case, one room, no capacity pressure; separate chance decisions from actual generation.",
        origin:
          "Entity capacity counts Groups, not Quantity. No Dice Quantity syntax was added.",
      },
      corpus,
      probability,
      phaseMilliseconds,
      observations,
    },
    null,
    2,
  ),
);
