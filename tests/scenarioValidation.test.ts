import { test } from "node:test";
import assert from "node:assert/strict";
import {
  scenarioFixture,
  scenarioFromLayout,
} from "./fixtures/scenarioFixture";
import {
  composeScenario,
  validateScenarioPlan,
  SCENARIO_TEMPLATES,
} from "../src/model/generation/scenario";
import type {
  ScenarioPlan,
  ScenarioCore,
  ScenarioCondition,
  ScenarioClue,
} from "../src/model/generation/scenario";
import {
  prepareScenarioModel,
  normalDistances,
} from "../src/model/generation/scenario/model";
import { ScenarioRun } from "../src/model/generation/scenario/runtime";
import { resolveObjectiveCandidates } from "../src/model/generation/scenario/templates";
import { buildScenarioDraft } from "../src/model/generation/scenario/composer";
import { finalizeScenarioPlan } from "../src/model/generation/scenario/plan";
import {
  makeClue,
  clueNarrative,
} from "../src/model/generation/scenario/narrative";
import {
  analyzeProgression,
  validateScenarioCondition,
} from "../src/model/generation/scenario/conditions";
import {
  fixedRoutingFixture,
  singleCellPiece,
  greedyRoutingFixture,
} from "./fixtures/fixedRoutingFixture";
import { enableFactionInput } from "./fixtures/factionGenerationFixture";
import { enableEncounterInput } from "./fixtures/encounterGenerationFixture";
async function setup(n = 4) {
  const x = await scenarioFixture(n),
    run = new ScenarioRun(x.context),
    model = await prepareScenarioModel(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
      x.factions,
      x.contents,
      run,
    ),
    r = await composeScenario(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
      x.factions,
      x.contents,
    );
  assert.equal(r.status, "success", JSON.stringify(r));
  if (r.status !== "success") throw Error();
  return { x, run, model, p: r.plan };
}
const validate = (x: Awaited<ReturnType<typeof scenarioFixture>>, p: unknown) =>
  validateScenarioPlan(
    x.context,
    x.composition,
    x.graph,
    x.placement,
    x.corridors,
    x.factions,
    x.contents,
    p,
  );
const core = (p: ScenarioPlan): ScenarioCore =>
  structuredClone({
    startingRoomKey: p.startingLocation.roomKey,
    selectedTemplateId: p.selectedTemplateId,
    objectives: p.objectives,
    clues: p.clues,
    events: p.events,
    hooks: p.hooks,
    resolutions: p.resolutions,
  });
test("independent Validator rejects reference, text, condition, guide, visibility, identity and statistic tampering without RNG", async () => {
  const { x, p } = await setup(),
    mutations: ((p: ScenarioPlan) => void)[] = [
      (q) => (q.encounterEntityIdentity = "bad"),
      (q) => (q.inputFingerprint.value = "bad"),
      (q) => (q.compositionIdentity = "bad"),
      (q) => (q.graphIdentity = "bad"),
      (q) => (q.placementIdentity = "bad"),
      (q) => (q.corridorIdentity = "bad"),
      (q) => (q.factionIdentity = "bad"),
      (q) => (q.schemaVersion = "bad" as never),
      (q) => (q.scenarioGenerationVersion = "bad" as never),
      (q) => (q.execution.scenarioAttemptIndex = -1),
      (q) => (q.execution.seed = "bad"),
      (q) => (q.startingLocation.roomKey = "missing"),
      (q) => (q.startingLocation.externalEntrance = true as never),
      (q) => (q.objectives = []),
      (q) => q.objectives.push(q.objectives[0]),
      (q) => (q.objectives[0].targets = [{ kind: "room", roomKey: "missing" }]),
      (q) => (q.objectives[0].kind = "contact-character"),
      (q) => (q.objectives[0].title.text = "架空の捕虜がいる"),
      (q) => (q.objectives[0].description.visibility = "public"),
      (q) => (q.objectives[0].successCondition = { kind: "always" }),
      (q) =>
        (q.objectives[0].successCondition = { kind: "all", conditions: [] }),
      (q) => (q.objectives[0].prerequisites = [q.objectives[0].key]),
      (q) => (q.objectives[0].assumptions = []),
      (q) => (q.clues[0].source = { kind: "entity", entityKey: "missing" }),
      (q) =>
        (q.clues[0].reveals = [{ kind: "faction", factionKey: "missing" }]),
      (q) => (q.clues[0].reliability = "confirmed-fact"),
      (q) => (q.clues[0].description.text = "物理的な手紙が生成済み"),
      (q) =>
        (q.clues[0].acquisitionCondition = {
          kind: "clue-acquired",
          clueKey: q.clues[0].key,
        }),
      (q) => (q.clues[0].prerequisites = ["missing"]),
      (q) => (q.events[0].references = [{ kind: "room", roomKey: "missing" }]),
      (q) => (q.events[0].description.text = "未定義の敵が攻撃する"),
      (q) => (q.events[0].suggestedOutcome.status = "confirmed" as never),
      (q) => (q.hooks[0].assumptions = []),
      (q) => (q.resolutions[0].condition = { kind: "always" }),
      (q) => q.roomGuides.pop(),
      (q) => (q.roomGuides[0].entityKeys = ["missing"]),
      (q) => q.roomGuides[0].normalConnectionKeys.push("secret-fake"),
      (q) => q.keyCharacters[0].quantity++,
      (q) => q.statistics.objectiveCount++,
      (q) => q.statistics.maxDependencyDepth++,
      (q) => (q.progression.dependencies = []),
      (q) => (q.constraintEvaluation.normalReachableRoomKeys = []),
      (q) => (q.playerBriefing.title = "秘密の目的を公開"),
      (q) =>
        ((q.objectives[0] as unknown as Record<string, unknown>).extra = true),
    ];
  // Empty assumptions are valid for exploration/contact; ensure the mutation fixture uses a kind with an explicit premise.
  if (p.objectives[0].assumptions.length === 0) mutations.splice(22, 1);
  for (const mutate of mutations) {
    const q = structuredClone(p);
    mutate(q);
    assert.equal((await validate(x, q)).valid, false, mutate.toString());
  }
  const valid = await validate(x, p);
  assert.equal(valid.valid, true);
  assert.equal(valid.metrics.randomWords, 0);
});
test("all supported Template targets resolve from actual facts; unavailable rescue/escort and unknown diplomacy cannot invent facts", async () => {
  const { model, run } = await setup(6),
    seen = new Set<string>();
  for (const template of SCENARIO_TEMPLATES) {
    const candidates = resolveObjectiveCandidates(model, template, run);
    if (template.weight === 0) {
      assert.equal(candidates.length, 0);
      assert.ok(template.restriction);
      continue;
    }
    if (candidates.length) seen.add(template.id);
    if (template.id === "faction-intervention")
      assert.equal(candidates.length, 0);
    for (const c of candidates) {
      for (const r of c.targets) {
        if (r.kind === "entity") {
          const e = model.facts.entitiesByKey.get(r.entityKey)!;
          if (c.kind === "contact-character") assert.equal(e.kind, "npc");
          if (c.kind === "retrieve-content") assert.equal(e.kind, "treasure");
          assert.ok(
            c.targets.some((t) => t.kind === "room" && t.roomKey === e.roomKey),
          );
        }
      }
    }
  }
  for (const id of [
    "exploration",
    "retrieval",
    "contact",
    "investigation",
    "threat-resolution",
    "location-discovery",
    "combined",
  ])
    assert.ok(seen.has(id));
});
test("OR alternatives retain a valid path when a GM-dependent clue is unavailable without adjudication", async () => {
  const { x, model, run } = await setup(),
    candidate = resolveObjectiveCandidates(
      model,
      SCENARIO_TEMPLATES.find((t) => t.id === "exploration")!,
      run,
    )[0],
    draft = buildScenarioDraft(model, candidate, candidate.roomKey, [], run),
    o = draft.objectives[0];
  const a = makeClue(
      model,
      o,
      { kind: "room", roomKey: candidate.roomKey },
      "clue-0001",
    ),
    b = makeClue(
      model,
      o,
      { kind: "room", roomKey: candidate.roomKey },
      "clue-0002",
    );
  a.acquisitionCondition = {
    kind: "all",
    conditions: [
      a.acquisitionCondition,
      { kind: "gm-adjudication", description: "任意の情報源をGMが採用する。" },
    ],
  };
  b.reliability = "confirmed-fact";
  Object.assign(b, clueNarrative(model, b));
  draft.clues = [a, b];
  o.successCondition = {
    kind: "all",
    conditions: [
      o.successCondition,
      {
        kind: "any",
        conditions: [
          { kind: "clue-acquired", clueKey: a.key },
          { kind: "clue-acquired", clueKey: b.key },
        ],
      },
    ],
  };
  const p = finalizeScenarioPlan(model, draft, 0, run);
  assert.ok(p.progression.withoutGmNodeKeys.includes(o.key));
  assert.ok(!p.progression.withoutGmNodeKeys.includes(a.key));
  assert.equal((await validate(x, p)).valid, true);
});
test("a mutually dependent OR cycle with a real escape path is feasible, whereas a closed required cycle is rejected", async () => {
  const { x, model, run, p } = await setup(),
    draft = core(p),
    a = draft.clues[0],
    b = draft.clues[1];
  a.acquisitionCondition = {
    kind: "any",
    conditions: [{ kind: "clue-acquired", clueKey: b.key }, { kind: "always" }],
  };
  b.acquisitionCondition = {
    kind: "all",
    conditions: [
      b.acquisitionCondition,
      { kind: "clue-acquired", clueKey: a.key },
    ],
  };
  const valid = finalizeScenarioPlan(model, draft, 0, run);
  assert.equal((await validate(x, valid)).valid, true);
  const invalid = core(p);
  invalid.clues[0].prerequisites = [invalid.clues[1].key];
  invalid.clues[1].prerequisites = [invalid.clues[0].key];
  assert.throws(() => analyzeProgression(model, invalid, run), /循環/);
});
test("positive Condition validation bounds recursion, rejects empty sets/bad kinds/references/self-dependence and distinguishes runtime from static possibility", async () => {
  const { model, run, p } = await setup(),
    kinds = new Map(p.progression.nodes.map((n) => [n.key, n.kind]));
  for (const c of [
    { kind: "all", conditions: [] },
    { kind: "any", conditions: [] },
    { kind: "room-visited", roomKey: "missing" },
    { kind: "objective-completed", objectiveKey: "missing" },
    { kind: "gm-adjudication", description: "" },
    { kind: "eval", code: "1" },
  ])
    assert.throws(() =>
      validateScenarioCondition(model, c as ScenarioCondition, kinds, run),
    );
  let deep: ScenarioCondition = { kind: "always" };
  for (let n = 0; n < 17; n++) deep = { kind: "all", conditions: [deep] };
  assert.throws(() => validateScenarioCondition(model, deep, kinds, run));
  assert.throws(() =>
    validateScenarioCondition(
      model,
      {
        kind: "all",
        conditions: Array.from({ length: 513 }, () => ({ kind: "always" })),
      },
      kinds,
      run,
    ),
  );
  const d = core(p);
  d.objectives[0].successCondition = {
    kind: "objective-completed",
    objectiveKey: d.objectives[0].key,
  };
  assert.throws(() => analyzeProgression(model, d, run), /自己依存/);
  assert.equal(
    p.constraintEvaluation.conditionScope,
    "static-possibility-not-session-success",
  );
});
test("room/entity/encounter/faction and briefing clue sources stay proposals rather than invented knowledge or objects", async () => {
  const { x, model, run, p } = await setup(5),
    d = core(p),
    o = d.objectives[0],
    npc = [...model.facts.entitiesByKey.values()].find(
      (e) => e.kind === "npc",
    )!,
    encounter = model.contents.encounters[0],
    faction = [...model.facts.factionsByKey.values()][0];
  d.clues = [
    { kind: "gm-briefing" },
    { kind: "room", roomKey: npc.roomKey },
    { kind: "entity", entityKey: npc.key },
    { kind: "encounter", encounterKey: encounter.key },
    { kind: "faction", factionKey: faction.key },
  ].map((s, i) =>
    makeClue(
      model,
      o,
      s as ScenarioClue["source"],
      `clue-${String(i + 1).padStart(4, "0")}`,
    ),
  );
  const q = finalizeScenarioPlan(model, d, 0, run);
  assert.equal((await validate(x, q)).valid, true);
  assert.ok(q.clues.every((c) => c.reliability === "gm-proposal"));
});
test("normal physical shortcuts from corridor merging count for reachability without becoming logical edges", async () => {
  const x = await scenarioFromLayout(
      await greedyRoutingFixture(true, "scenario-merge", undefined, (i) => {
        enableFactionInput(i, 2);
        enableEncounterInput(i);
      }),
    ),
    run = new ScenarioRun(x.context),
    model = await prepareScenarioModel(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
      x.factions,
      x.contents,
      run,
    );
  assert.ok(x.corridors.statistics.additionalPhysicalAdjacencyCount > 0);
  const physical = model.upstream.upstream.graph.edges.find(
    (e) =>
      !x.graph.edges.some(
        (g) =>
          g.sourceRoomKey === e.sourceRoomKey &&
          g.targetRoomKey === e.targetRoomKey,
      ),
  )!;
  assert.ok(physical);
  assert.ok(
    normalDistances(model, physical.sourceRoomKey, run).has(
      physical.targetRoomKey,
    ),
  );
});
test("secret discovery references actual secret endpoints, keeps normal distance separate and requires GM judgement", async () => {
  const x = await scenarioFromLayout(
      await fixedRoutingFixture(
        4,
        4,
        [
          { piece: singleCellPiece("a", ["east", "south"]), x: 0, y: 0 },
          { piece: singleCellPiece("b", ["west", "south"]), x: 3, y: 0 },
          { piece: singleCellPiece("c", ["north", "west"]), x: 3, y: 3 },
        ],
        [
          [0, 1, "corridor"],
          [1, 2, "corridor"],
          [0, 2, "secret"],
        ],
        undefined,
        "scenario-secret",
        (i) => {
          enableFactionInput(i, 2);
          enableEncounterInput(i);
        },
      ),
    ),
    run = new ScenarioRun(x.context),
    model = await prepareScenarioModel(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
      x.factions,
      x.contents,
      run,
    ),
    c = resolveObjectiveCandidates(
      model,
      SCENARIO_TEMPLATES.find((t) => t.id === "secret-discovery")!,
      run,
    )[0];
  assert.ok(c);
  const connection = c.targets.find((r) => r.kind === "connection")!;
  assert.equal(
    x.corridors.connections.find((e) => e.edgeKey === connection.edgeKey)!.type,
    "secret",
  );
  const p = finalizeScenarioPlan(
    model,
    buildScenarioDraft(model, c, c.roomKey, [], run),
    0,
    run,
  );
  assert.equal(p.constraintEvaluation.feasibility, "requires-gm-adjudication");
  assert.equal((await validate(x, p)).valid, true);
  const keys = c.targets.filter((r) => r.kind === "room").map((r) => r.roomKey);
  assert.equal(normalDistances(model, keys[0], run).get(keys[1]), 6);
});
test("explicit hostile/rival Relations and contested controls support intervention, while neutral/unknown never become invented conflict", async () => {
  const { finalizeFactionPlan } = await import(
    "../src/model/generation/factions/plan"
  );
  const { prepareFactionModel } = await import(
    "../src/model/generation/factions/model"
  );
  const { FactionRun } = await import(
    "../src/model/generation/factions/runtime"
  );
  const { generateEncountersAndEntities } = await import(
    "../src/model/generation/encounters"
  );
  for (const relation of ["hostile", "rival", "neutral", "unknown"] as const) {
    const x = await scenarioFixture(4),
      fr = new FactionRun(x.context),
      fm = await prepareFactionModel(
        x.context,
        x.composition,
        x.graph,
        x.placement,
        x.corridors,
        fr,
      ),
      f = x.factions.factions,
      fp = finalizeFactionPlan(
        fm,
        f,
        [{ sourceFactionKey: f[0].key, targetFactionKey: f[1].key, relation }],
        x.factions.roomControls,
        0,
        fr,
      ),
      e = await generateEncountersAndEntities(
        x.context,
        x.composition,
        x.graph,
        x.placement,
        x.corridors,
        fp,
      );
    assert.equal(e.status, "success");
    if (e.status !== "success") throw Error();
    const run = new ScenarioRun(x.context),
      m = await prepareScenarioModel(
        x.context,
        x.composition,
        x.graph,
        x.placement,
        x.corridors,
        fp,
        e.plan,
        run,
      ),
      candidates = resolveObjectiveCandidates(
        m,
        SCENARIO_TEMPLATES.find((t) => t.id === "faction-intervention")!,
        run,
      );
    assert.equal(
      candidates.length > 0,
      relation === "hostile" || relation === "rival",
    );
    if (candidates.length) {
      const p = finalizeScenarioPlan(
        m,
        buildScenarioDraft(m, candidates[0], candidates[0].roomKey, [], run),
        0,
        run,
      );
      assert.equal(
        (
          await validateScenarioPlan(
            x.context,
            x.composition,
            x.graph,
            x.placement,
            x.corridors,
            fp,
            e.plan,
            p,
          )
        ).valid,
        true,
      );
    }
  }
});
test("independent validation derives Guide and statistic fields from legal alternate clue conditions, not from a generation replay", async () => {
  const { x, model, run, p } = await setup(),
    draft = core(p);
  draft.clues[0].acquisitionCondition = {
    kind: "all",
    conditions: [
      { kind: "always" },
      { kind: "gm-adjudication", description: "GMが導入で情報を提示する。" },
    ],
  };
  const q = finalizeScenarioPlan(model, draft, 7, run);
  assert.equal((await validate(x, q)).valid, true);
  assert.equal(q.execution.scenarioAttemptIndex, 7);
});
test("normal traversal cancellation consumes a shared budget and never caches an incomplete distance table", async () => {
  const { x, model } = await setup(8);
  let checks = 0;
  const interrupted = new ScenarioRun(x.context, {
    signal: {
      get aborted() {
        return ++checks > 5;
      },
    },
  });
  assert.throws(
    () =>
      normalDistances(
        model,
        [...model.facts.roomsByKey.keys()][0],
        interrupted,
      ),
    (e: unknown) =>
      !!e && typeof e === "object" && "status" in e && e.status === "cancelled",
  );
  assert.equal(model.distanceCache.size, 0);
  assert.ok(interrupted.metrics.workUnits > 0);
  const complete = new ScenarioRun(x.context);
  assert.equal(
    normalDistances(model, [...model.facts.roomsByKey.keys()][0], complete)
      .size,
    8,
  );
  assert.equal(model.distanceCache.size, 1);
});
test("generated size limits are budget failures while oversized imported Plans are invalid", async () => {
  const { model, run, p } = await setup(1);
  const { validateScenarioUsingModel } = await import(
    "../src/model/generation/scenario/validation"
  );
  const large = { ...p, extra: "x".repeat(8 * 1024 * 1024) };
  assert.equal(
    validateScenarioUsingModel(model, large, run)?.code,
    "SCENARIO_PLAN_INVALID",
  );
  assert.throws(
    () => validateScenarioUsingModel(model, large, run, true),
    (e: unknown) =>
      !!e &&
      typeof e === "object" &&
      "status" in e &&
      e.status === "budget-exceeded",
  );
});
test("discarding an invalid draft restores objective/clue/event sets while retaining consumed work and stable final keys", async () => {
  const { model, run } = await setup(),
    c = resolveObjectiveCandidates(
      model,
      SCENARIO_TEMPLATES.find((t) => t.id === "exploration")!,
      run,
    )[0],
    bad = buildScenarioDraft(model, c, c.roomKey, [], run),
    before = run.metrics.workUnits;
  run.scenarioAttempt();
  bad.clues[0].prerequisites = [bad.clues[1].key];
  bad.clues[1].prerequisites = [bad.clues[0].key];
  assert.throws(() => finalizeScenarioPlan(model, bad, 0, run));
  run.backtrack();
  run.scenarioAttempt();
  const valid = finalizeScenarioPlan(
    model,
    buildScenarioDraft(model, c, c.roomKey, [], run),
    0,
    run,
  );
  assert.equal(valid.objectives[0].key, "objective-0001");
  assert.equal(valid.clues[0].prerequisites.length, 0);
  assert.equal(valid.events.length, 1);
  assert.equal(run.metrics.attempts, 2);
  assert.equal(run.metrics.backtrackSteps, 1);
  assert.ok(run.metrics.workUnits > before);
});
test("versioned Scenario attempt and existing backtrack limits do not reset after discarded branches", async () => {
  const x = await scenarioFixture(
      1,
      (i) => (i.profileSnapshot.limits.maxBacktrackSteps = 1),
    ),
    run = new ScenarioRun(x.context);
  for (let n = 0; n < 64; n++) run.scenarioAttempt();
  assert.throws(
    () => run.scenarioAttempt(),
    (e: unknown) =>
      !!e &&
      typeof e === "object" &&
      "status" in e &&
      e.status === "budget-exceeded",
  );
  assert.equal(run.metrics.attempts, 64);
  run.backtrack();
  assert.throws(() => run.backtrack());
  assert.equal(run.metrics.backtrackSteps, 1);
});
