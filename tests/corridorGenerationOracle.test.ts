import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fixedRoutingFixture,
  singleCellPiece,
} from "./fixtures/fixedRoutingFixture";
import { sampleCompositionFixture } from "./fixtures/compositionFixture";
import { settingsOf } from "../src/model/generation/profile";
import { createGenerationRecipe } from "../src/model/generation/recipe";
import { buildGenerationContext } from "../src/model/generation/context";
import { generateRoomComposition } from "../src/model/generation/composition";
import { generateDungeonGraph } from "../src/model/generation/graph";
import { generateRoomPlacement } from "../src/model/generation/placement";
import {
  generateCorridors,
  validateCorridorPlan,
} from "../src/model/generation/corridors";
import type { RoomPlacementPlan } from "../src/model/generation/placement";
import type { CorridorPlan } from "../src/model/generation/corridors";
import type { GenerationContext } from "../src/model/generation/context";
import type { Piece } from "../src/model/types";
const key = (p: { x: number; y: number }) => `${p.x},${p.y}`;
// Independent test-only enumeration of pair assignments and length-bounded simple paths.
function oracle(context: GenerationContext, placement: RoomPlacementPlan) {
  const rooms = new Map(placement.rooms.map((r) => [r.roomKey, r])),
    obstacles = new Set(placement.rooms.flatMap((r) => r.cells.map(key))),
    used = new Set<string>(),
    occupied = new Map<string, string>(),
    max = context.settings.routing.maxCorridorLengthCells ?? 5,
    total = context.settings.routing.maxTotalCorridorCells ?? 16384;
  const paths = (
    start: { x: number; y: number },
    goal: { x: number; y: number },
    type: string,
  ) => {
    const result: { x: number; y: number }[][] = [],
      seen = new Set([key(start)]),
      path = [start];
    const visit = (p: { x: number; y: number }) => {
      if (p.x === goal.x && p.y === goal.y) {
        result.push([...path]);
        return;
      }
      if (path.length >= max) return;
      for (const [dx, dy] of [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
      ]) {
        const q = { x: p.x + dx, y: p.y + dy },
          k = key(q),
          owner = occupied.get(k);
        if (
          q.x < 0 ||
          q.y < 0 ||
          q.x >= placement.mapBounds.width ||
          q.y >= placement.mapBounds.height ||
          obstacles.has(k) ||
          seen.has(k) ||
          (owner &&
            !(
              owner === "corridor" &&
              type === "corridor" &&
              context.settings.routing.allowCorridorMerging
            ))
        )
          continue;
        seen.add(k);
        path.push(q);
        visit(q);
        path.pop();
        seen.delete(k);
      }
    };
    const owner = occupied.get(key(start));
    if (
      !obstacles.has(key(start)) &&
      (!owner ||
        (owner === "corridor" &&
          type === "corridor" &&
          context.settings.routing.allowCorridorMerging))
    )
      visit(start);
    return result;
  };
  const visit = (index: number): boolean => {
    if (index === placement.connections.length) return true;
    const e = placement.connections[index];
    for (const pair of e.candidates) {
      const a = JSON.stringify([e.sourceRoomKey, pair.sourceConnectorId]),
        b = JSON.stringify([e.targetRoomKey, pair.targetConnectorId]);
      if (used.has(a) || used.has(b)) continue;
      const ca = rooms
          .get(e.sourceRoomKey)!
          .connectors.find((c) => c.id === pair.sourceConnectorId)!,
        cb = rooms
          .get(e.targetRoomKey)!
          .connectors.find((c) => c.id === pair.targetConnectorId)!;
      for (const path of pair.direct
        ? [[]]
        : paths(ca.outside, cb.outside, e.type)) {
        const added = path.filter((p) => !occupied.has(key(p)));
        if (occupied.size + added.length > total) continue;
        used.add(a);
        used.add(b);
        for (const p of added) occupied.set(key(p), e.type);
        if (visit(index + 1)) return true;
        for (const p of added) occupied.delete(key(p));
        used.delete(a);
        used.delete(b);
      }
    }
    return false;
  };
  return visit(0);
}
function checkPlan(
  context: GenerationContext,
  placement: RoomPlacementPlan,
  plan: CorridorPlan,
) {
  const obstacles = new Set(placement.rooms.flatMap((r) => r.cells.map(key))),
    ports = new Set<string>(),
    expected = new Map<
      string,
      { mask: number; owners: Set<string>; type: string }
    >(),
    rooms = new Map(placement.rooms.map((r) => [r.roomKey, r]));
  let length = 0;
  const bit = (dx: number, dy: number) =>
      dx === 1 ? 2 : dx === -1 ? 8 : dy === 1 ? 4 : 1,
    inside = { north: 4, east: 8, south: 1, west: 2 };
  for (const r of plan.connections) {
    for (const [room, id] of [
      [r.sourceRoomKey, r.sourceConnectorId],
      [r.targetRoomKey, r.targetConnectorId],
    ]) {
      const k = JSON.stringify([room, id]);
      assert.ok(!ports.has(k));
      ports.add(k);
    }
    const a = rooms
        .get(r.sourceRoomKey)!
        .connectors.find((c) => c.id === r.sourceConnectorId)!,
      b = rooms
        .get(r.targetRoomKey)!
        .connectors.find((c) => c.id === r.targetConnectorId)!;
    if (r.geometry.kind === "direct") {
      assert.deepEqual(a.boundary, b.boundary);
      continue;
    }
    const cells = r.geometry.cells;
    assert.deepEqual(cells[0], a.outside);
    assert.deepEqual(cells.at(-1), b.outside);
    assert.ok(
      cells.length <= (context.settings.routing.maxCorridorLengthCells ?? 4096),
    );
    assert.equal(new Set(cells.map(key)).size, cells.length);
    length += cells.length;
    for (let i = 0; i < cells.length; i++) {
      const p = cells[i];
      assert.ok(
        Number.isInteger(p.x) &&
          Number.isInteger(p.y) &&
          p.x >= 0 &&
          p.y >= 0 &&
          p.x < placement.mapBounds.width &&
          p.y < placement.mapBounds.height,
      );
      assert.ok(!obstacles.has(key(p)));
      if (i)
        assert.equal(
          Math.abs(p.x - cells[i - 1].x) + Math.abs(p.y - cells[i - 1].y),
          1,
        );
      let mask = i
        ? bit(cells[i - 1].x - p.x, cells[i - 1].y - p.y)
        : inside[a.direction];
      mask |=
        i + 1 < cells.length
          ? bit(cells[i + 1].x - p.x, cells[i + 1].y - p.y)
          : inside[b.direction];
      let old = expected.get(key(p));
      if (old)
        assert.ok(
          context.settings.routing.allowCorridorMerging &&
            old.type === "corridor" &&
            r.type === "corridor",
        );
      else {
        old = { mask: 0, owners: new Set(), type: r.type };
        expected.set(key(p), old);
      }
      old.mask |= mask;
      old.owners.add(r.edgeKey);
    }
  }
  assert.equal(plan.network.cells.length, expected.size);
  for (const c of plan.network.cells) {
    const e = expected.get(key(c))!;
    assert.ok(e);
    assert.equal(c.connections, e.mask);
    assert.deepEqual(c.sourceConnectionIds, [...e.owners].sort());
    assert.equal(c.type, e.type);
  }
  assert.equal(plan.statistics.totalPathCellCount, length);
  assert.equal(plan.statistics.uniqueCorridorCellCount, expected.size);
  assert.ok(
    expected.size <= (context.settings.routing.maxTotalCorridorCells ?? 16384),
  );
  assert.equal(plan.statistics.normalPhysicallyConnected, true);
}
test("4–6 cell maps agree with exhaustive pair/simple-path reference, including safe proofs and secret separation", async (t) => {
  let cases = 0,
    proofs = 0,
    successes = 0;
  const run = async (x: Awaited<ReturnType<typeof fixedRoutingFixture>>) => {
    const possible = oracle(x.context, x.placement),
      r = await generateCorridors(
        x.context,
        x.composition,
        x.graph,
        x.placement,
      );
    cases++;
    if (r.status === "proven-impossible") {
      proofs++;
      assert.equal(possible, false);
    }
    if (r.status === "success") {
      successes++;
      assert.equal(possible, true);
      checkPlan(x.context, x.placement, r.plan);
      assert.equal(
        (
          await validateCorridorPlan(
            x.context,
            x.composition,
            x.graph,
            x.placement,
            r.plan,
          )
        ).valid,
        true,
      );
    } else
      assert.ok(
        ["proven-impossible", "search-exhausted", "budget-exceeded"].includes(
          r.status,
        ),
        JSON.stringify(r),
      );
  };
  for (const total of [1, 2, 3])
    await run(
      await fixedRoutingFixture(
        4,
        4,
        [
          { piece: singleCellPiece("a", ["east"]), x: 0, y: 1 },
          { piece: singleCellPiece("b", ["west"]), x: 3, y: 1 },
        ],
        [[0, 1, "corridor"]],
        (p) => {
          p.routing.maxCorridorLengthCells = 2;
          p.routing.maxTotalCorridorCells = total;
        },
      ),
    );
  for (const total of [4, 5, 6])
    await run(
      await fixedRoutingFixture(
        4,
        4,
        [
          { piece: singleCellPiece("a", ["east"]), x: 0, y: 0 },
          { piece: singleCellPiece("b", ["west"]), x: 3, y: 3 },
        ],
        [[0, 1, "door"]],
        (p) => {
          p.routing.maxCorridorLengthCells = 5;
          p.routing.maxTotalCorridorCells = total;
        },
      ),
    );
  const l: Piece = {
    id: "l",
    name: "L",
    shape: "custom",
    cells: [
      { x: 0, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: 2 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
    ],
    connectors: [
      {
        id: "south",
        direction: "south",
        position: { x: 2, y: 0 },
        width: 1,
        kind: "door",
      },
    ],
  };
  for (const max of [5, 9])
    await run(
      await fixedRoutingFixture(
        5,
        5,
        [
          { piece: singleCellPiece("a", ["east"]), x: 0, y: 2 },
          { piece: l, x: 2, y: 1 },
        ],
        [[0, 1, "corridor"]],
        (p) => {
          p.routing.maxCorridorLengthCells = max;
          p.limits.maxRoutingAttempts = 40;
        },
      ),
    );
  for (const merging of [true, false])
    for (const total of [8, 9, 10])
      await run(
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
          (p) => {
            p.routing.maxCorridorLengthCells = 5;
            p.routing.maxTotalCorridorCells = total;
            p.routing.allowCorridorMerging = merging;
            p.limits.maxRoutingAttempts = 1000;
          },
        ),
      );
  for (const merging of [true, false])
    await run(
      await fixedRoutingFixture(
        6,
        6,
        [
          { piece: singleCellPiece("a", ["south"]), x: 3, y: 0 },
          { piece: singleCellPiece("b", ["south", "east"]), x: 0, y: 0 },
          { piece: singleCellPiece("c", ["west", "east"]), x: 1, y: 0 },
          { piece: singleCellPiece("d", ["east"]), x: 1, y: 1 },
        ],
        [
          [0, 1, "corridor"],
          [1, 2, "corridor"],
          [2, 3, "corridor"],
        ],
        (p) => {
          p.routing.allowCorridorMerging = merging;
          p.routing.maxCorridorLengthCells = 7;
        },
      ),
    );
  assert.equal(cases, 16);
  assert.ok(proofs >= 2);
  assert.ok(successes >= 8);
  t.diagnostic(JSON.stringify({ cases, proofs, successes }));
});
test("Phase 3-05 fixed 100 seeds: every successful full pipeline satisfies independent path/mask invariants", async (t) => {
  const input = sampleCompositionFixture(),
    p = input.profileSnapshot;
  p.scale.maxMapWidthCells = 64;
  p.scale.maxMapHeightCells = 64;
  p.limits.maxTotalWorkUnits = 500000;
  input.effectiveSettings = settingsOf(p);
  const counts = {
    composition: 0,
    graph: 0,
    placement: 0,
    routing: 0,
    failures: {} as Record<string, number>,
  };
  for (let seed = 0; seed < 100; seed++) {
    const ready = await buildGenerationContext(
      await createGenerationRecipe(input, `placement-corpus-${seed}`),
    );
    assert.equal(ready.status, "ready");
    if (ready.status !== "ready") throw Error();
    const c = await generateRoomComposition(ready.context);
    if (c.status !== "success") {
      counts.failures[`composition:${c.status}`] =
        (counts.failures[`composition:${c.status}`] ?? 0) + 1;
      continue;
    }
    counts.composition++;
    const g = await generateDungeonGraph(ready.context, c.plan);
    if (g.status !== "success") {
      counts.failures[`graph:${g.status}`] =
        (counts.failures[`graph:${g.status}`] ?? 0) + 1;
      continue;
    }
    counts.graph++;
    const placement = await generateRoomPlacement(
      ready.context,
      c.plan,
      g.plan,
    );
    if (placement.status !== "success") {
      counts.failures[`placement:${placement.status}`] =
        (counts.failures[`placement:${placement.status}`] ?? 0) + 1;
      continue;
    }
    counts.placement++;
    const r = await generateCorridors(
      ready.context,
      c.plan,
      g.plan,
      placement.plan,
    );
    if (r.status !== "success") {
      assert.notEqual(r.status, "invalid-input", JSON.stringify(r));
      counts.failures[`routing:${r.status}`] =
        (counts.failures[`routing:${r.status}`] ?? 0) + 1;
      continue;
    }
    counts.routing++;
    checkPlan(ready.context, placement.plan, r.plan);
    assert.equal(
      (
        await validateCorridorPlan(
          ready.context,
          c.plan,
          g.plan,
          placement.plan,
          r.plan,
        )
      ).valid,
      true,
    );
  }
  assert.equal(counts.composition, 100);
  assert.equal(counts.graph, 100);
  assert.equal(counts.placement, 100);
  assert.ok(counts.routing > 0);
  t.diagnostic(JSON.stringify(counts));
});
