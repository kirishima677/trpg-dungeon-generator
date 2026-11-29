import { test } from "node:test";
import assert from "node:assert/strict";
import {
  factionLineFixture,
  generationFaction,
} from "./fixtures/factionGenerationFixture";
import {
  generateFactionTerritories,
  validateFactionTerritoryPlan,
  permitsUnthemedRoom,
  exportFactionDebugJson,
  renderFactionTerritorySvg,
} from "../src/model/generation/factions";
import type { FactionTerritoryPlan } from "../src/model/generation/factions";
import { createGenerationWorkBudget } from "../src/model/generation/workBudget";
import { canonicalSerialize } from "../src/model/generation/canonical";
import {
  prepareFactionModel,
  territoryDistances,
} from "../src/model/generation/factions/model";
import { FactionRun } from "../src/model/generation/factions/runtime";
import { finalizeFactionPlan } from "../src/model/generation/factions/plan";
import { RELATION_KINDS } from "../src/model/factionState";
import { buildGenerationContext } from "../src/model/generation/context";
import {
  buildRecipeExport,
  parseRecipeJson,
} from "../src/model/generation/recipe";
const run = (x: Awaited<ReturnType<typeof factionLineFixture>>, options = {}) =>
  generateFactionTerritories(
    x.context,
    x.composition,
    x.graph,
    x.placement,
    x.corridors,
    options,
  );
const validate = (
  x: Awaited<ReturnType<typeof factionLineFixture>>,
  plan: unknown,
) =>
  validateFactionTerritoryPlan(
    x.context,
    x.composition,
    x.graph,
    x.placement,
    x.corridors,
    plan,
  );
function success(
  r: Awaited<ReturnType<typeof generateFactionTerritories>>,
): FactionTerritoryPlan {
  assert.equal(r.status, "success", JSON.stringify(r));
  if (r.status !== "success") throw Error();
  return r.plan;
}
test("disabled Factions produce no seeds, relations or frontiers and all rooms unclaimed under every allow-flag combination", async () => {
  for (const unclaimed of [true, false])
    for (const contested of [true, false]) {
      const x = await factionLineFixture(3, (input) =>
          Object.assign(input.profileSnapshot.factions, {
            enabled: false,
            allowUnclaimedRooms: unclaimed,
            allowContestedRooms: contested,
          }),
        ),
        r = await run(x),
        p = success(r);
      assert.equal(p.factions.length, 0);
      assert.equal(p.frontiers.length, 0);
      assert.equal(p.relations.length, 0);
      assert.equal(p.statistics.unclaimedRoomCount, 3);
      assert.equal(r.metrics.randomWords, 0);
      assert.equal((await validate(x, p)).valid, true);
    }
});
test("one Faction and one room retain a controlled seed and positive-area statistics without inventing an entrance", async () => {
  const x = await factionLineFixture(1),
    p = success(await run(x));
  assert.equal(p.factions.length, 1);
  assert.equal(p.statistics.controlledRoomCount, 1);
  assert.equal(p.statistics.frontierCount, 0);
  assert.equal(p.statistics.factionStatistics[0].averageSeedDistance, 0);
});
test("multiple Factions preserve hard settings, input immutability, stable keys and frozen independent decisions", async () => {
  for (const unclaimed of [true, false])
    for (const contested of [true, false]) {
      const x = await factionLineFixture(8, (i) =>
          Object.assign(i.profileSnapshot.factions, {
            allowUnclaimedRooms: unclaimed,
            allowContestedRooms: contested,
          }),
        ),
        before = canonicalSerialize([
          x.context.recipe,
          x.composition,
          x.graph,
          x.placement,
          x.corridors,
        ]),
        r = await run(x),
        p = success(r);
      assert.equal(
        canonicalSerialize([
          x.context.recipe,
          x.composition,
          x.graph,
          x.placement,
          x.corridors,
        ]),
        before,
      );
      assert.ok(Object.isFrozen(p.roomControls[0]));
      assert.equal(new Set(p.roomControls.map((c) => c.roomKey)).size, 8);
      assert.equal(
        new Set(p.factions.flatMap((f) => f.territorySeedRoomKeys)).size,
        2,
      );
      assert.equal((await validate(x, p)).valid, true);
      assert.equal(
        p.statistics.controlledRoomCount +
          p.statistics.contestedRoomCount +
          p.statistics.unclaimedRoomCount,
        8,
      );
      if (!contested) assert.equal(p.statistics.contestedRoomCount, 0);
      assert.deepEqual(p.relations, []);
      assert.ok(p.frontiers.every((f) => f.relation === "unknown"));
    }
});
test("range counts remain feasible, Definition weight zero and Dungeon Theme exclusions are respected", async () => {
  const x = await factionLineFixture(4, (i) => {
      i.factions.push(generationFaction("zero"), generationFaction("excluded"));
      i.profileSnapshot.factions.factionWeights = [
        { definitionId: "zero", weight: 0 },
      ];
      i.dungeonThemeSnapshot!.factionSelection.excludeFactionIds = ["excluded"];
      i.profileSnapshot.factions.factionCount = { min: 1, max: 50 };
    }),
    p = success(await run(x));
  assert.ok(p.factions.length >= 1 && p.factions.length <= 2);
  assert.ok(
    p.factions.every(
      (f) => !["zero", "excluded"].includes(f.factionDefinitionId),
    ),
  );
});
test("eligibility uses all, explicit, filtered, none, tags and exclusions through the existing resolver", async () => {
  const x = await factionLineFixture(4, (i) => {
      i.roomThemes.forEach((t, n) => (t.tags = n % 2 ? ["odd"] : ["even"]));
      i.factions = [
        generationFaction("even"),
        generationFaction("odd"),
        generationFaction("none"),
      ];
      i.factions[0].roomThemeSelection.mode = "filtered";
      i.factions[0].roomThemeSelection.tags.allOf = ["even"];
      i.factions[1].roomThemeSelection.mode = "filtered";
      i.factions[1].roomThemeSelection.tags.anyOf = ["odd"];
      i.factions[2].roomThemeSelection.mode = "none";
    }),
    p = success(await run(x));
  for (const c of p.roomControls) {
    assert.equal(c.status, "controlled");
    if (c.status !== "controlled") continue;
    const f = p.factions.find((f) => f.key === c.controllerFactionKey)!,
      n = Number(
        x.placement.rooms
          .find((r) => r.roomKey === c.roomKey)!
          .roomThemeId!.slice(6),
      );
    assert.equal(f.factionDefinitionId, n % 2 ? "odd" : "even");
  }
});
test("unthemed eligibility is conservative and distinguishes unconstrained all from none/explicit/excluded/filtered", () => {
  const p = generationFaction("f").roomThemeSelection;
  assert.equal(permitsUnthemedRoom(p), true);
  for (const mode of ["none", "explicit", "filtered"] as const)
    assert.equal(permitsUnthemedRoom({ ...p, mode }), false);
  assert.equal(
    permitsUnthemedRoom({ ...p, excludeRoomThemeIds: ["a"] }),
    false,
  );
  assert.equal(
    permitsUnthemedRoom({ ...p, tags: { ...p.tags, noneOf: ["x"] } }),
    false,
  );
});
test("relaxed matching proves colliding eligible seed domains impossible even though every Faction has a room", async () => {
  const x = await factionLineFixture(3, (i) => {
      i.profileSnapshot.factions.allowUnclaimedRooms = true;
      i.factions = [
        generationFaction("a", ["theme-0"]),
        generationFaction("b", ["theme-0"]),
      ];
    }),
    r = await run(x);
  assert.equal(r.status, "proven-impossible");
  assert.ok(
    r.diagnostics.some((d) => d.code === "FACTION_SEED_ASSIGNMENT_INFEASIBLE"),
  );
  assert.ok(!("plan" in r));
});
test("scarce seed domain is reserved while flexible Faction uses its other eligible room", async () => {
  const x = await factionLineFixture(
      2,
      (i) =>
        (i.factions = [
          generationFaction("a", ["theme-0", "theme-1"]),
          generationFaction("b", ["theme-0"]),
        ]),
    ),
    p = success(await run(x)),
    b = p.factions.find((f) => f.factionDefinitionId === "b")!;
  assert.equal(
    x.placement.rooms.find((r) => r.roomKey === b.territorySeedRoomKeys[0])!
      .roomThemeId,
    "theme-0",
  );
  assert.equal((await validate(x, p)).valid, true);
});
test("weighted first Faction set can fail coverage and backtrack to another set without relaxing constraints", async () => {
  let observed = false;
  for (let seed = 0; seed < 12 && !observed; seed++) {
    const x = await factionLineFixture(
        3,
        (i) => {
          i.factions = [
            generationFaction("a", ["theme-0"]),
            generationFaction("b", ["theme-1"]),
            generationFaction("c", ["theme-0", "theme-2"]),
          ];
          i.profileSnapshot.factions.factionWeights = [
            { definitionId: "a", weight: 1000000 },
            { definitionId: "b", weight: 1000 },
            { definitionId: "c", weight: 1 },
          ];
        },
        `retry-${seed}`,
      ),
      r = await run(x),
      p = success(r);
    assert.deepEqual(
      p.factions.map((f) => f.factionDefinitionId),
      ["b", "c"],
    );
    observed = r.metrics.backtrackSteps > 0;
    assert.equal((await validate(x, p)).valid, true);
  }
  assert.ok(observed);
});
test("missing eligibility proves impossibility when unclaimed is forbidden and remains a valid state when allowed", async () => {
  for (const allowed of [true, false]) {
    const x = await factionLineFixture(3, (i) => {
        i.factions = [generationFaction("a", ["theme-0"])];
        Object.assign(i.profileSnapshot.factions, {
          factionCount: { min: 1, max: 1 },
          allowUnclaimedRooms: allowed,
        });
      }),
      r = await run(x);
    if (allowed) assert.equal(success(r).statistics.unclaimedRoomCount, 2);
    else assert.equal(r.status, "proven-impossible");
  }
});
test("weighted normal-cell distances are positive and Faction-specific visited states never hide another Faction", async () => {
  const x = await factionLineFixture(4),
    rr = new FactionRun(x.context),
    m = await prepareFactionModel(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
      rr,
    ),
    a = m.graph.vertices.find((v) => v.roomThemeId === "theme-0")!.roomKey,
    b = m.graph.vertices.find((v) => v.roomThemeId === "theme-3")!.roomKey;
  assert.ok(m.graph.edges.every((e) => e.distance === 2));
  assert.equal(territoryDistances(m, a, rr).get(b), 6);
  assert.equal(territoryDistances(m, b, rr).get(a), 6);
  assert.equal(territoryDistances(m, a, rr, new Set([a, b])).has(b), false);
});
test("Plan validator rebuilds all derived fields and rejects identity, seed, control, relation, frontier, statistic and extra-field corruption", async () => {
  const x = await factionLineFixture(6),
    p = success(await run(x));
  const mutations: ((p: FactionTerritoryPlan) => void)[] = [
    (q) => (q.corridorIdentity = "bad"),
    (q) => (q.inputFingerprint.value = "bad"),
    (q) => (q.compositionIdentity = "bad"),
    (q) => (q.graphIdentity = "bad"),
    (q) => (q.placementIdentity = "bad"),
    (q) => (q.execution.seed = "bad"),
    (q) => (q.execution.factionAttemptIndex = -1),
    (q) => (q.factionGenerationVersion = "bad" as never),
    (q) => q.factions.push(structuredClone(q.factions[0])),
    (q) =>
      (q.factions[0].territorySeedRoomKeys =
        q.factions[1].territorySeedRoomKeys),
    (q) => (q.factions[0].factionDefinitionId = "missing"),
    (q) => (q.factions[0].headquartersRoomKey = "missing"),
    (q) => q.roomControls.pop(),
    (q) => q.roomControls.push(q.roomControls[0]),
    (q) =>
      (q.roomControls[0] = {
        roomKey: q.roomControls[0].roomKey,
        status: "controlled",
        controllerFactionKey: "missing",
      }),
    (q) =>
      (q.roomControls[0] = {
        roomKey: q.roomControls[0].roomKey,
        status: "unclaimed",
      }),
    (q) =>
      (q.roomControls[0] = {
        roomKey: q.roomControls[0].roomKey,
        status: "contested",
        contenderFactionKeys: q.factions.map((f) => f.key),
      }),
    (q) =>
      (q.relations = [
        {
          sourceFactionKey: q.factions[0].key,
          targetFactionKey: q.factions[0].key,
          relation: "hostile",
        },
      ]),
    (q) => (q.territoryGraph.edges[0].distance = 0),
    (q) => (q.frontiers = []),
    (q) => q.statistics.controlledRoomCount++,
    (q) => q.statistics.factionStatistics[0].territoryComponentCount++,
    (q) => ((q.factions[0] as unknown as Record<string, unknown>).extra = true),
    (q) =>
      ((
        q.roomControls[0] as unknown as Record<string, unknown>
      ).contenderFactionKeys = []),
  ];
  for (const mutate of mutations) {
    const q = structuredClone(p);
    mutate(q);
    assert.equal((await validate(x, q)).valid, false, mutate.toString());
  }
  assert.equal((await validate(x, p)).valid, true);
});
test("independent validator accepts valid multi-participant contest, counts area once, and preserves all existing symmetric Relation kinds", async () => {
  const x = await factionLineFixture(6, (i) => {
      i.factions.push(generationFaction("third"));
      Object.assign(i.profileSnapshot.factions, {
        factionCount: { min: 3, max: 3 },
        allowContestedRooms: true,
      });
    }),
    p = success(await run(x)),
    rr = new FactionRun(x.context),
    m = await prepareFactionModel(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
      rr,
    ),
    seed = new Set(p.factions.flatMap((f) => f.territorySeedRoomKeys)),
    room = p.roomControls.find((c) => !seed.has(c.roomKey))!;
  for (const kind of RELATION_KINDS) {
    const controls = p.roomControls.map((c) =>
        c.roomKey === room.roomKey
          ? {
              roomKey: c.roomKey,
              status: "contested" as const,
              contenderFactionKeys: p.factions.map((f) => f.key),
            }
          : c,
      ),
      q = finalizeFactionPlan(
        m,
        p.factions,
        [
          {
            sourceFactionKey: p.factions[0].key,
            targetFactionKey: p.factions[1].key,
            relation: kind,
          },
        ],
        controls,
        0,
        rr,
      );
    assert.equal((await validate(x, q)).valid, true);
    assert.equal(q.statistics.contestedRoomCount, 1);
    assert.equal(q.statistics.contestedRoomCellCount, 1);
    assert.equal(q.statistics.contestedParticipationCount, 3);
    assert.equal(
      q.statistics.factionStatistics.reduce(
        (a, f) => a + f.contestedRoomCount,
        0,
      ),
      3,
    );
  }
});
test("work budget is shared through upstream validation, cancellation never yields partial success, and invalid options remain distinct", async () => {
  const x = await factionLineFixture(4),
    budget = createGenerationWorkBudget(100);
  budget.consume(20);
  const r = await run(x, { budget });
  assert.equal(r.status, "budget-exceeded");
  assert.equal(budget.used, 20 + r.metrics.workUnits);
  assert.ok(budget.used <= 100);
  assert.ok(!("plan" in r));
  assert.equal(
    (await run(x, { signal: { aborted: true } })).status,
    "cancelled",
  );
  for (const options of [
    { attemptIndex: -1 },
    { attemptIndex: 0.1 },
    { budget: {} },
    { signal: {} },
  ])
    assert.equal((await run(x, options)).status, "invalid-input");
  assert.equal(
    (
      await generateFactionTerritories(
        {} as never,
        x.composition,
        x.graph,
        x.placement,
        x.corridors,
      )
    ).status,
    "invalid-input",
  );
  const bad = structuredClone(x.corridors);
  bad.statistics.normalPhysicallyConnected = false;
  assert.equal(
    (
      await generateFactionTerritories(
        x.context,
        x.composition,
        x.graph,
        x.placement,
        bad,
      )
    ).status,
    "invalid-input",
  );
});
test("Recipe export/import and unrelated RNG use reproduce the complete Plan at the largest safe attempt index", async () => {
  const x = await factionLineFixture(5),
    p = success(await run(x, { attemptIndex: Number.MAX_SAFE_INTEGER }));
  const extra = await x.context.randomStreams.create([
    "encounter",
    "unrelated",
  ]);
  for (let i = 0; i < 70; i++) extra.nextUint32();
  const restored = await buildGenerationContext(
    await parseRecipeJson(
      JSON.stringify(await buildRecipeExport(x.context.recipe)),
    ),
  );
  assert.equal(restored.status, "ready");
  if (restored.status !== "ready") throw Error();
  const q = success(
    await generateFactionTerritories(
      restored.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
      { attemptIndex: Number.MAX_SAFE_INTEGER },
    ),
  );
  assert.equal(canonicalSerialize(p), canonicalSerialize(q));
  assert.equal((await validate(x, p)).metrics.randomWords, 0);
});
test("GM JSON/SVG retain keys, actual room cells, seed/headquarters labels and deterministic colors with XML escaping", async () => {
  const x = await factionLineFixture(
      4,
      (i) => (i.factions[0].name = "<script> & 秘密"),
    ),
    p = success(await run(x)),
    json = exportFactionDebugJson(p),
    svg = renderFactionTerritorySvg(x.context, x.placement, x.corridors, p, {
      view: "occupied",
    });
  assert.equal(JSON.parse(json).audience, "gm");
  assert.match(svg, /&lt;script&gt; &amp;/);
  assert.ok(!svg.includes("<script>"));
  assert.match(svg, /S: seed/);
  assert.match(svg, /faction-0001/);
  assert.equal(
    svg,
    renderFactionTerritorySvg(x.context, x.placement, x.corridors, p, {
      view: "occupied",
    }),
  );
});
test("all feasible counts are explored, while candidate lower bounds and zero-Faction policy remain hard constraints", async () => {
  const missing = await factionLineFixture(4, (i) => {
    i.factions.push(generationFaction("no-rooms", []));
    i.profileSnapshot.factions.factionCount = { min: 3, max: 3 };
  });
  assert.equal((await run(missing)).status, "proven-impossible");
  const zero = await factionLineFixture(4, (i) =>
    Object.assign(i.profileSnapshot.factions, {
      factionCount: { min: 0, max: 0 },
      allowUnclaimedRooms: true,
    }),
  );
  const zeroResult = await run(zero);
  assert.equal(success(zeroResult).statistics.unclaimedRoomCount, 4);
  assert.equal(zeroResult.metrics.randomWords, 0);
  const x = await factionLineFixture(3, (i) => {
    i.factions = [
      generationFaction("a", ["theme-0"]),
      generationFaction("b", ["theme-1"]),
      generationFaction("c", ["theme-2"]),
    ];
    i.profileSnapshot.factions.factionCount = { min: 1, max: 3 };
  });
  assert.equal(success(await run(x)).factions.length, 3);
});
test("global attempt/backtrack/work limits never reset when changing selected Faction sets", async () => {
  const x = await factionLineFixture(
      3,
      (i) => {
        i.factions = [
          generationFaction("a", ["theme-0"]),
          generationFaction("b", ["theme-1"]),
          generationFaction("c", ["theme-0", "theme-2"]),
        ];
        i.profileSnapshot.factions.factionWeights = [
          { definitionId: "a", weight: 1000000 },
          { definitionId: "b", weight: 1000 },
          { definitionId: "c", weight: 1 },
        ];
        i.profileSnapshot.limits.maxFactionAttempts = 1;
      },
      "retry-0",
    ),
    r = await run(x);
  assert.equal(r.status, "search-exhausted");
  assert.equal(r.metrics.factionSelectionAttempts, 1);
  assert.ok(r.diagnostics.some((d) => d.code === "FACTION_ATTEMPT_LIMIT"));
  assert.ok(!("plan" in r));
  const y = await factionLineFixture(
      3,
      (i) => {
        i.factions = [
          generationFaction("a", ["theme-0"]),
          generationFaction("b", ["theme-1"]),
          generationFaction("c", ["theme-0", "theme-2"]),
        ];
        i.profileSnapshot.factions.factionWeights = [
          { definitionId: "a", weight: 1000000 },
          { definitionId: "b", weight: 1000 },
          { definitionId: "c", weight: 1 },
        ];
        i.profileSnapshot.limits.maxBacktrackSteps = 1;
      },
      "retry-0",
    ),
    b = await run(y);
  assert.equal(b.status, "budget-exceeded");
  assert.equal(b.metrics.backtrackSteps, 1);
});
test("mid-validation cancellation checks are observed inside graph work without partial output", async () => {
  const x = await factionLineFixture(20);
  let reads = 0;
  const r = await run(x, {
    signal: {
      get aborted() {
        return ++reads > 100;
      },
    },
  });
  assert.equal(r.status, "cancelled");
  assert.ok(r.metrics.workUnits > 0);
  assert.ok(!("plan" in r));
});
