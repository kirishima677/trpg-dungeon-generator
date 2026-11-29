import { test } from "node:test";
import assert from "node:assert/strict";
import {
  compositionFixture,
  compositionPiece,
} from "./fixtures/compositionFixture";
import {
  factionLineFixture,
  enableFactionInput,
  factionPipeline,
} from "./fixtures/factionGenerationFixture";
import { fixedRoutingFixture } from "./fixtures/fixedRoutingFixture";
import { generateCorridors } from "../src/model/generation/corridors";
import {
  generateFactionTerritories,
  validateFactionTerritoryPlan,
  renderFactionTerritorySvg,
} from "../src/model/generation/factions";
import { prepareFactionModel } from "../src/model/generation/factions/model";
import { FactionRun } from "../src/model/generation/factions/runtime";
import { finalizeFactionPlan } from "../src/model/generation/factions/plan";
import type { PlannedRoomControl } from "../src/model/generation/factions";
test("an actual unthemed Composition room is eligible only for unrestricted all and produces no new persistent data", async () => {
  const input = compositionFixture();
  enableFactionInput(input, 1);
  input.roomThemes = [];
  input.profileSnapshot.scale.roomCount = { min: 1, max: 1 };
  Object.assign(input.profileSnapshot.roomComposition, {
    allowUnthemedRooms: true,
    defaultRoomThemeWeight: 0,
    unthemedRoomWeight: 1,
  });
  const x = await factionPipeline(input, "unthemed");
  assert.equal(x.stage, "complete", JSON.stringify(x));
  if (x.stage !== "complete") throw Error();
  assert.equal(x.composition.rooms[0].roomThemeId, null);
  const r = await generateFactionTerritories(
    x.context,
    x.composition,
    x.graph,
    x.placement,
    x.corridors,
  );
  assert.equal(r.status, "success", JSON.stringify(r));
  if (r.status !== "success") throw Error();
  assert.equal(r.plan.statistics.controlledRoomCount, 1);
});
test("nonrectangular rotated Piece statistics and contested SVG use actual occupied cells, not bounding boxes", async () => {
  const piece = compositionPiece("L", 2, 2, 2);
  piece.cells = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
  ];
  const x = await fixedRoutingFixture(
      2,
      2,
      [{ piece, x: 0, y: 0, rotation: 90 }],
      [],
      undefined,
      "L-territory",
      (i) => enableFactionInput(i, 1),
    ),
    r = await generateCorridors(x.context, x.composition, x.graph, x.placement);
  assert.equal(r.status, "success");
  if (r.status !== "success") throw Error();
  const f = await generateFactionTerritories(
    x.context,
    x.composition,
    x.graph,
    x.placement,
    r.plan,
  );
  assert.equal(f.status, "success");
  if (f.status !== "success") throw Error();
  assert.equal(f.plan.statistics.controlledRoomCellCount, 3);
  assert.equal(
    f.plan.statistics.factionStatistics[0].controlledRoomCellCount,
    3,
  );
  const svg = renderFactionTerritorySvg(x.context, x.placement, r.plan, f.plan);
  assert.equal((svg.match(/fill-opacity="0.58"/g) ?? []).length, 3);
});
test("frontiers rebuild all control-state pairs, omit equal contender sets and unclaimed pairs, and count components with contests separately", async () => {
  const x = await factionLineFixture(8, (i) =>
      Object.assign(i.profileSnapshot.factions, {
        allowUnclaimedRooms: true,
        allowContestedRooms: true,
      }),
    ),
    r = await generateFactionTerritories(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
    );
  assert.equal(r.status, "success");
  if (r.status !== "success") throw Error();
  const run = new FactionRun(x.context),
    model = await prepareFactionModel(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
      run,
    ),
    byTheme = (n: number) =>
      x.placement.rooms.find((r) => r.roomThemeId === `theme-${n}`)!.roomKey,
    fs = structuredClone(r.plan.factions);
  fs[0].territorySeedRoomKeys = [byTheme(0)];
  fs[0].headquartersRoomKey = byTheme(0);
  fs[1].territorySeedRoomKeys = [byTheme(7)];
  fs[1].headquartersRoomKey = byTheme(7);
  const controls: PlannedRoomControl[] = Array.from({ length: 8 }, (_, i) =>
      i === 0 || i === 3
        ? {
            roomKey: byTheme(i),
            status: "controlled",
            controllerFactionKey: fs[0].key,
          }
        : i === 7
          ? {
              roomKey: byTheme(i),
              status: "controlled",
              controllerFactionKey: fs[1].key,
            }
          : i === 1 || i === 2
            ? {
                roomKey: byTheme(i),
                status: "contested",
                contenderFactionKeys: fs.map((f) => f.key),
              }
            : { roomKey: byTheme(i), status: "unclaimed" },
    ),
    p = finalizeFactionPlan(model, fs, [], controls, 0, run);
  assert.equal(
    (
      await validateFactionTerritoryPlan(
        x.context,
        x.composition,
        x.graph,
        x.placement,
        x.corridors,
        p,
      )
    ).valid,
    true,
  );
  assert.equal(p.statistics.factionStatistics[0].territoryComponentCount, 2);
  assert.equal(p.statistics.factionStatistics[0].componentsWithContested, 1);
  assert.equal(p.frontiers.length, 4);
  assert.ok(
    p.frontiers.every(
      (e) =>
        !(e.sourceRoomKey === byTheme(1) && e.targetRoomKey === byTheme(2)),
    ),
  );
  assert.equal(p.statistics.contestedRoomCellCount, 2);
  assert.equal(p.statistics.contestedParticipationCount, 4);
  assert.match(
    renderFactionTerritorySvg(x.context, x.placement, x.corridors, p),
    /territory-hatch/,
  );
});
test("200 feasible rooms retain hard invariants and independent validation at the existing map/system upper bound", async () => {
  const x = await factionLineFixture(
      200,
      (i) => enableFactionInput(i, 8),
      "upper-faction-test",
    ),
    r = await generateFactionTerritories(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
    );
  assert.equal(r.status, "success", JSON.stringify(r));
  if (r.status !== "success") throw Error();
  assert.equal(r.plan.factions.length, 8);
  assert.equal(r.plan.roomControls.length, 200);
  assert.equal(r.plan.statistics.controlledRoomCellCount, 200);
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
  assert.ok(r.metrics.workUnits <= x.context.settings.limits.maxTotalWorkUnits);
});
test("seed lookahead backtracks an attractive but conflicting seed and reserves every scarce representative", async () => {
  const { generationFaction } = await import(
    "./fixtures/factionGenerationFixture"
  );
  const x = await factionLineFixture(4, (i) => {
      enableFactionInput(i, 3);
      i.factions = [
        generationFaction("a", ["theme-1", "theme-3"]),
        generationFaction("b", ["theme-1", "theme-2"]),
        generationFaction("c", ["theme-1", "theme-2"]),
      ];
      i.profileSnapshot.factions.allowUnclaimedRooms = true;
    }),
    r = await generateFactionTerritories(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
    );
  assert.equal(r.status, "success", JSON.stringify(r));
  if (r.status !== "success") throw Error();
  const a = r.plan.factions.find((f) => f.factionDefinitionId === "a")!;
  assert.equal(
    x.placement.rooms.find(
      (room) => room.roomKey === a.territorySeedRoomKeys[0],
    )!.roomThemeId,
    "theme-3",
  );
  assert.ok(r.metrics.backtrackSteps >= 1);
  assert.equal(r.plan.statistics.unclaimedRoomCount, 1);
});
test("bounded repair strictly removes an isolated component without stealing seeds or splitting the donor, and counters/budget are never refunded", async () => {
  const { repairTerritories } = await import(
    "../src/model/generation/factions/search"
  );
  const x = await factionLineFixture(5),
    r = await generateFactionTerritories(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
    );
  assert.equal(r.status, "success");
  if (r.status !== "success") throw Error();
  const run = new FactionRun(x.context),
    m = await prepareFactionModel(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
      run,
    ),
    room = (n: number) =>
      x.placement.rooms.find((r) => r.roomThemeId === `theme-${n}`)!.roomKey,
    fs = structuredClone(r.plan.factions);
  fs[0].territorySeedRoomKeys = [room(0)];
  fs[0].headquartersRoomKey = room(0);
  fs[1].territorySeedRoomKeys = [room(1)];
  fs[1].headquartersRoomKey = room(1);
  const controls = new Map(
      Array.from({ length: 5 }, (_, n) => [
        room(n),
        {
          roomKey: room(n),
          status: "controlled" as const,
          controllerFactionKey: n === 0 || n === 3 ? fs[0].key : fs[1].key,
        },
      ]),
    ),
    old = finalizeFactionPlan(m, fs, [], [...controls.values()], 0, run),
    before = run.metrics.workUnits;
  repairTerritories(m, fs, controls, run);
  const p = finalizeFactionPlan(m, fs, [], [...controls.values()], 0, run);
  assert.ok(run.metrics.workUnits > before);
  assert.ok(run.metrics.territoryRepairs > 0);
  assert.ok(
    p.statistics.factionStatistics.reduce(
      (s, f) => s + f.territoryComponentCount,
      0,
    ) <
      old.statistics.factionStatistics.reduce(
        (s, f) => s + f.territoryComponentCount,
        0,
      ),
  );
  for (const f of fs)
    assert.equal(
      controls.get(f.territorySeedRoomKeys[0])!.controllerFactionKey,
      f.key,
    );
  assert.equal(
    (
      await validateFactionTerritoryPlan(
        x.context,
        x.composition,
        x.graph,
        x.placement,
        x.corridors,
        p,
      )
    ).valid,
    true,
  );
});
test("oversized generated Plans reach a size budget while oversized imported Plans are invalid, never a proof of impossibility", async () => {
  const { validateFactionsUsingModel } = await import(
    "../src/model/generation/factions/validation"
  );
  const { FactionStop } = await import(
    "../src/model/generation/factions/runtime"
  );
  const x = await factionLineFixture(3),
    r = await generateFactionTerritories(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
    );
  assert.equal(r.status, "success");
  if (r.status !== "success") throw Error();
  const run = new FactionRun(x.context),
    model = await prepareFactionModel(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
      run,
    ),
    large = { ...r.plan, extra: "x".repeat(4 * 1024 * 1024) };
  assert.equal(
    validateFactionsUsingModel(model, large, run)?.code,
    "FACTION_PLAN_SIZE_LIMIT",
  );
  assert.throws(
    () => validateFactionsUsingModel(model, large, run, true),
    (e: unknown) => e instanceof FactionStop && e.status === "budget-exceeded",
  );
});
