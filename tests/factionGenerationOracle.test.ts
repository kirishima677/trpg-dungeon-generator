import { test } from "node:test";
import assert from "node:assert/strict";
import {
  factionLineFixture,
  generationFaction,
  enableFactionInput,
  factionPipeline,
} from "./fixtures/factionGenerationFixture";
import { sampleCompositionFixture } from "./fixtures/compositionFixture";
import {
  greedyRoutingFixture,
  fixedRoutingFixture,
  singleCellPiece,
} from "./fixtures/fixedRoutingFixture";
import { generateCorridors } from "../src/model/generation/corridors";
import {
  generateFactionTerritories,
  validateFactionTerritoryPlan,
} from "../src/model/generation/factions";
import {
  prepareFactionModel,
  territoryDistances,
} from "../src/model/generation/factions/model";
import { FactionRun } from "../src/model/generation/factions/runtime";
import { finalizeFactionPlan } from "../src/model/generation/factions/plan";
import { canonicalSerialize } from "../src/model/generation/canonical";
import type {
  PlannedRoomControl,
  FactionTerritoryPlan,
} from "../src/model/generation/factions";
// Independent tiny exhaustive reference: subsets, injective seeds, then all legal room controls.
function oracle(
  eligibility: boolean[][],
  countMin: number,
  countMax: number,
  unclaimed: boolean,
  contested: boolean,
) {
  const n = eligibility[0].length,
    selected: number[] = [],
    seeds = new Map<number, number>();
  function controls(i: number): boolean {
    if (i === n) return true;
    if ([...seeds.values()].includes(i)) return controls(i + 1);
    const candidates = selected.filter((f) => eligibility[f][i]);
    for (const _f of candidates) if (controls(i + 1)) return true;
    if (contested)
      for (let a = 0; a < candidates.length; a++)
        for (let b = a + 1; b < candidates.length; b++)
          if (controls(i + 1)) return true;
    return unclaimed && controls(i + 1);
  }
  function assign(i: number, used: Set<number>): boolean {
    if (i === selected.length) return controls(0);
    const f = selected[i];
    for (let r = 0; r < n; r++)
      if (eligibility[f][r] && !used.has(r)) {
        used.add(r);
        seeds.set(f, r);
        if (assign(i + 1, used)) return true;
        seeds.delete(f);
        used.delete(r);
      }
    return false;
  }
  function subsets(i: number, count: number): boolean {
    if (selected.length === count) return assign(0, new Set());
    for (let f = i; f < eligibility.length; f++) {
      selected.push(f);
      if (subsets(f + 1, count)) return true;
      selected.pop();
    }
    return false;
  }
  for (let count = countMin; count <= countMax; count++)
    if (subsets(0, count)) return true;
  return false;
}
function independentChecks(
  p: FactionTerritoryPlan,
  eligibility: Map<string, Set<string>>,
) {
  const keys = new Set(p.factions.map((f) => f.key)),
    rooms = new Set<string>(),
    seeds = new Set<string>();
  let owned = 0,
    contested = 0,
    unclaimed = 0;
  for (const c of p.roomControls) {
    assert.ok(!rooms.has(c.roomKey));
    rooms.add(c.roomKey);
    const members =
      c.status === "controlled"
        ? [c.controllerFactionKey]
        : c.status === "contested"
          ? c.contenderFactionKeys
          : [];
    for (const f of members) {
      assert.ok(keys.has(f));
      const def = p.factions.find((x) => x.key === f)!.factionDefinitionId;
      assert.ok(eligibility.get(def)!.has(c.roomKey));
    }
    if (c.status === "controlled") owned++;
    else if (c.status === "contested") {
      contested++;
      assert.ok(members.length >= 2);
      assert.equal(new Set(members).size, members.length);
    } else unclaimed++;
  }
  for (const f of p.factions) {
    const seed = f.territorySeedRoomKeys[0];
    assert.ok(!seeds.has(seed));
    seeds.add(seed);
    const c = p.roomControls.find((c) => c.roomKey === seed)!;
    assert.equal(c.status, "controlled");
    if (c.status === "controlled") assert.equal(c.controllerFactionKey, f.key);
  }
  assert.equal(p.statistics.controlledRoomCount, owned);
  assert.equal(p.statistics.contestedRoomCount, contested);
  assert.equal(p.statistics.unclaimedRoomCount, unclaimed);
  assert.equal(owned + contested + unclaimed, p.statistics.roomCount);
  const seen = new Set<string>();
  for (const e of p.frontiers) {
    assert.ok(e.sourceRoomKey < e.targetRoomKey);
    const key = JSON.stringify([e.sourceRoomKey, e.targetRoomKey]);
    assert.ok(!seen.has(key));
    seen.add(key);
    assert.ok(
      p.territoryGraph.edges.some(
        (g) =>
          g.sourceRoomKey === e.sourceRoomKey &&
          g.targetRoomKey === e.targetRoomKey,
      ),
    );
  }
}
test("2–6 rooms / 1–3 Factions agree with exhaustive subset, seed and control reference under all flags", async (t) => {
  let cases = 0,
    proofs = 0,
    successes = 0;
  for (let n = 2; n <= 6; n++)
    for (let variant = 0; variant < 3; variant++)
      for (const unclaimed of [true, false])
        for (const contested of [true, false]) {
          const count = Math.min(3, n),
            eligibility = Array.from({ length: 3 }, (_, f) =>
              Array.from({ length: n }, (_, r) =>
                variant === 0
                  ? r === 0
                  : variant === 1
                    ? (f + r) % 3 !== 0
                    : f === 0 || r % 3 === f,
              ),
            ),
            possible = oracle(eligibility, count, count, unclaimed, contested),
            x = await factionLineFixture(
              n,
              (input) => {
                input.factions = eligibility.map((row, f) =>
                  generationFaction(
                    `f-${f}`,
                    row.flatMap((allowed, r) =>
                      allowed ? [`theme-${r}`] : [],
                    ),
                  ),
                );
                Object.assign(input.profileSnapshot.factions, {
                  factionCount: { min: count, max: count },
                  allowUnclaimedRooms: unclaimed,
                  allowContestedRooms: contested,
                });
              },
              `oracle-${n}-${variant}-${unclaimed}-${contested}`,
            ),
            r = await generateFactionTerritories(
              x.context,
              x.composition,
              x.graph,
              x.placement,
              x.corridors,
            );
          cases++;
          if (r.status === "proven-impossible") {
            proofs++;
            assert.equal(possible, false);
          } else {
            assert.equal(r.status, "success", JSON.stringify(r));
            if (r.status !== "success") throw Error();
            assert.equal(possible, true);
            successes++;
            const map = new Map(
              x.context.recipe.inputSnapshot.factions.map((f, i) => [
                f.id,
                new Set(
                  x.placement.rooms
                    .filter(
                      (room) =>
                        eligibility[i][Number(room.roomThemeId!.slice(6))],
                    )
                    .map((room) => room.roomKey),
                ),
              ]),
            );
            independentChecks(r.plan, map);
            assert.equal(
              (
                await validateFactionTerritoryPlan(
                  x.context,
                  x.composition,
                  x.graph,
                  x.placement,
                  x.corridors,
                  r.plan,
                )
              ).valid,
              true,
            );
          }
        }
  assert.equal(cases, 60);
  assert.ok(proofs > 0 && successes > 0);
  t.diagnostic(JSON.stringify({ cases, proofs, successes }));
});
test("physical merge shortcuts become territory edges and frontiers while the logical graph stays unchanged", async () => {
  const results = [];
  for (const merge of [false, true]) {
    const x = await greedyRoutingFixture(
        merge,
        "faction-merge",
        undefined,
        (input) => enableFactionInput(input, 2),
      ),
      r = await generateCorridors(
        x.context,
        x.composition,
        x.graph,
        x.placement,
      );
    assert.equal(r.status, "success");
    if (r.status !== "success") throw Error();
    const before = canonicalSerialize(x.graph),
      f = await generateFactionTerritories(
        x.context,
        x.composition,
        x.graph,
        x.placement,
        r.plan,
      );
    assert.equal(f.status, "success", JSON.stringify(f));
    if (f.status !== "success") throw Error();
    assert.equal(canonicalSerialize(x.graph), before);
    assert.equal(
      f.plan.territoryGraph.edges.length,
      r.plan.physicalAdjacency.filter((a) => a.visibility === "normal").length,
    );
    results.push(f.plan);
  }
  assert.ok(
    results[1].territoryGraph.edges.length >
      results[0].territoryGraph.edges.length,
  );
  assert.ok(results[1].statistics.additionalPhysicalAdjacencyCount > 0);
});
test("secret edges never shorten normal distance or connect an otherwise fragmented owned territory", async () => {
  const x = await fixedRoutingFixture(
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
    (p) => (p.limits.maxTotalWorkUnits = 1000000),
    "territory-secret",
    (i) => enableFactionInput(i, 2),
  );
  const r = await generateCorridors(
    x.context,
    x.composition,
    x.graph,
    x.placement,
  );
  assert.equal(r.status, "success");
  if (r.status !== "success") throw Error();
  const run = new FactionRun(x.context),
    model = await prepareFactionModel(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      r.plan,
      run,
    ),
    a = x.placement.rooms.find((v) => v.roomThemeId === "theme-0")!.roomKey,
    b = x.placement.rooms.find((v) => v.roomThemeId === "theme-1")!.roomKey,
    c = x.placement.rooms.find((v) => v.roomThemeId === "theme-2")!.roomKey;
  assert.equal(
    model.graph.edges.some(
      (e) => e.sourceRoomKey === a && e.targetRoomKey === c,
    ),
    false,
  );
  assert.equal(territoryDistances(model, a, run).get(c), 6);
  const factions = [
      {
        key: "faction-0001",
        factionDefinitionId: "faction-def-0",
        territorySeedRoomKeys: [a],
        headquartersRoomKey: a,
      },
      {
        key: "faction-0002",
        factionDefinitionId: "faction-def-1",
        territorySeedRoomKeys: [b],
        headquartersRoomKey: b,
      },
    ],
    controls: PlannedRoomControl[] = [
      {
        roomKey: a,
        status: "controlled",
        controllerFactionKey: "faction-0001",
      },
      {
        roomKey: b,
        status: "controlled",
        controllerFactionKey: "faction-0002",
      },
      {
        roomKey: c,
        status: "controlled",
        controllerFactionKey: "faction-0001",
      },
    ],
    p = finalizeFactionPlan(model, factions, [], controls, 0, run);
  assert.equal(p.statistics.factionStatistics[0].territoryComponentCount, 2);
  assert.equal(p.frontiers.length, 2);
  assert.equal(
    (
      await validateFactionTerritoryPlan(
        x.context,
        x.composition,
        x.graph,
        x.placement,
        r.plan,
        p,
      )
    ).valid,
    true,
  );
});
test("fixed 100 upstream seeds: Faction reach and success denominators are reported separately and all successes satisfy independent invariants", async (t) => {
  const input = sampleCompositionFixture(),
    p = input.profileSnapshot;
  enableFactionInput(input, 2);
  p.scale.maxMapWidthCells = 64;
  p.scale.maxMapHeightCells = 64;
  p.limits.maxTotalWorkUnits = 500000;
  const counts = {
    seeds: 100,
    composition: 0,
    graph: 0,
    placement: 0,
    routing: 0,
    faction: 0,
    validated: 0,
    failures: {} as Record<string, number>,
  };
  for (let seed = 0; seed < 100; seed++) {
    const x = await factionPipeline(input, `placement-corpus-${seed}`);
    for (const [index, stage] of [
      "composition",
      "graph",
      "placement",
      "routing",
    ].entries())
      if (
        x.stage === "complete" ||
        ["composition", "graph", "placement", "routing"].indexOf(x.stage) >
          index
      )
        counts[stage as "composition"]++;
    if (x.stage !== "complete") {
      const k = `${x.stage}:${x.status}`;
      counts.failures[k] = (counts.failures[k] ?? 0) + 1;
      continue;
    }
    const r = await generateFactionTerritories(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
    );
    if (r.status !== "success") {
      const k = `faction:${r.status}`;
      counts.failures[k] = (counts.failures[k] ?? 0) + 1;
      assert.notEqual(r.status, "invalid-input", JSON.stringify(r));
      continue;
    }
    counts.faction++;
    independentChecks(
      r.plan,
      new Map(
        x.context.recipe.inputSnapshot.factions.map((f) => [
          f.id,
          new Set(x.placement.rooms.map((v) => v.roomKey)),
        ]),
      ),
    );
    assert.equal(
      (
        await validateFactionTerritoryPlan(
          x.context,
          x.composition,
          x.graph,
          x.placement,
          x.corridors,
          r.plan,
        )
      ).valid,
      true,
    );
    counts.validated++;
  }
  assert.equal(counts.composition, 100);
  assert.equal(counts.graph, 100);
  assert.equal(counts.placement, 100);
  assert.ok(counts.routing > 0);
  assert.equal(counts.faction, counts.routing);
  t.diagnostic(JSON.stringify(counts));
});
