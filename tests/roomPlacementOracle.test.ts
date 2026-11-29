import { test } from "node:test";
import assert from "node:assert/strict";
import { placementFixture } from "./fixtures/placementFixture";
import {
  compositionPiece,
  sampleCompositionFixture,
} from "./fixtures/compositionFixture";
import {
  generateRoomPlacement,
  validateRoomPlacementPlan,
} from "../src/model/generation/placement";
import { generateRoomComposition } from "../src/model/generation/composition";
import { generateDungeonGraph } from "../src/model/generation/graph";
import type { DungeonGraphPlan } from "../src/model/generation/graph";
import { createGenerationRecipe } from "../src/model/generation/recipe";
import { buildGenerationContext } from "../src/model/generation/context";
import type { GenerationContext } from "../src/model/generation/context";
import { settingsOf } from "../src/model/generation/profile";

// Test-only enumerator. Geometry, collision and Manhattan distance are independent
// of the production prepared variants, grid, score, candidates and search.
function geometryOracle(context: GenerationContext, graph: DungeonGraphPlan) {
  const { maxMapWidthCells: w, maxMapHeightCells: h } = context.settings.scale,
    c = context.settings.placement.roomClearanceCells,
    placed: { x: number; y: number }[][] = [];
  const options = graph.vertices.map((v) => {
    const seen = new Set<string>(),
      result: { x: number; y: number }[][] = [];
    for (const candidate of v.eligiblePieceCandidates) {
      const piece = context.catalogs.pieces.get(candidate.pieceId)!;
      for (const variant of candidate.variants) {
        const raw = piece.cells.map((p) =>
            variant.rotation === 0
              ? { x: p.x, y: p.y }
              : variant.rotation === 90
                ? { x: -p.y, y: p.x }
                : variant.rotation === 180
                  ? { x: -p.x, y: -p.y }
                  : { x: p.y, y: -p.x },
          ),
          minX = Math.min(...raw.map((p) => p.x)),
          minY = Math.min(...raw.map((p) => p.y)),
          shape = raw.map((p) => ({ x: p.x - minX, y: p.y - minY }));
        const width = Math.max(...shape.map((p) => p.x)) + 1,
          height = Math.max(...shape.map((p) => p.y)) + 1;
        for (let y = 0; y + height <= h; y++)
          for (let x = 0; x + width <= w; x++) {
            const cells = shape
                .map((p) => ({ x: p.x + x, y: p.y + y }))
                .sort((a, b) => a.y - b.y || a.x - b.x),
              key = JSON.stringify(cells);
            if (!seen.has(key)) {
              seen.add(key);
              result.push(cells);
            }
          }
      }
    }
    return result;
  });
  function visit(index: number): boolean {
    if (index === options.length) return true;
    for (const cells of options[index]) {
      if (
        placed.some((other) =>
          other.some((a) =>
            cells.some((b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) <= c),
          ),
        )
      )
        continue;
      if (
        placed.reduce((n, p) => n + p.length, 0) + cells.length >
        (context.settings.scale.maxTotalOccupiedRoomCells ?? Infinity)
      )
        continue;
      placed.push(cells);
      if (visit(index + 1)) return true;
      placed.pop();
    }
    return false;
  }
  return visit(0);
}
test("small maps (4–8 cells each side, 1–4 rooms) agree with exhaustive geometry reference for impossibility proofs", async () => {
  let checked = 0,
    proofs = 0;
  for (const size of [4, 6, 8])
    for (let n = 1; n <= 4; n++)
      for (const clearance of [0, 1, 2 * size - 2]) {
        const x = await placementFixture((p, i) => {
          p.scale.roomCount = { min: n, max: n };
          p.scale.maxMapWidthCells = size;
          p.scale.maxMapHeightCells = size;
          p.placement.roomClearanceCells = clearance;
          p.topology.additionalConnectionCount = { min: 0, max: 0 };
          p.limits.maxTotalWorkUnits = 300000;
          p.limits.maxPlacementAttempts = 300;
          const l = compositionPiece("l", 2, 2, 4);
          l.cells = l.cells.filter((c) => c.x === 0 || c.y === 0);
          l.connectors = [
            {
              id: "ln",
              position: { x: 0, y: 0 },
              direction: "north",
              kind: "door",
              width: 1,
            },
            {
              id: "lw",
              position: { x: 0, y: 0 },
              direction: "west",
              kind: "door",
              width: 1,
            },
            {
              id: "le",
              position: { x: 1, y: 0 },
              direction: "east",
              kind: "door",
              width: 1,
            },
            {
              id: "ls",
              position: { x: 0, y: 1 },
              direction: "south",
              kind: "door",
              width: 1,
            },
          ];
          i.pieces = [
            compositionPiece("one", 1, 1, 4),
            l,
            compositionPiece("two", 2, 1, 4),
          ];
        }, `oracle-${size}-${n}-${clearance}`);
        const possible = geometryOracle(x.context, x.graph),
          r = await generateRoomPlacement(x.context, x.composition, x.graph);
        checked++;
        if (r.status === "proven-impossible") {
          proofs++;
          assert.equal(possible, false);
        }
        if (r.status === "success") {
          assert.equal(possible, true);
          assert.equal(
            (
              await validateRoomPlacementPlan(
                x.context,
                x.composition,
                x.graph,
                r.plan,
              )
            ).valid,
            true,
          );
        } else
          assert.ok(
            [
              "proven-impossible",
              "search-exhausted",
              "budget-exceeded",
            ].includes(r.status),
            JSON.stringify(r),
          );
      }
  assert.equal(checked, 36);
  assert.ok(proofs >= 9);
});
test("100 fixed-seed composition/graph/placement pipelines maintain every final invariant", async () => {
  const input = sampleCompositionFixture(),
    p = input.profileSnapshot;
  p.scale.maxMapWidthCells = 64;
  p.scale.maxMapHeightCells = 64;
  p.limits.maxTotalWorkUnits = 500000;
  input.effectiveSettings = settingsOf(p);
  let compositionSuccess = 0,
    graphSuccess = 0,
    placementSuccess = 0;
  const failures: Record<string, number> = {};
  for (let seed = 0; seed < 100; seed++) {
    const c = await buildGenerationContext(
      await createGenerationRecipe(input, `placement-corpus-${seed}`),
    );
    assert.equal(c.status, "ready");
    if (c.status !== "ready") throw Error();
    const composition = await generateRoomComposition(c.context);
    if (composition.status !== "success") {
      failures[`composition:${composition.status}`] =
        (failures[`composition:${composition.status}`] ?? 0) + 1;
      continue;
    }
    compositionSuccess++;
    const graph = await generateDungeonGraph(c.context, composition.plan);
    if (graph.status !== "success") {
      failures[`graph:${graph.status}`] =
        (failures[`graph:${graph.status}`] ?? 0) + 1;
      continue;
    }
    graphSuccess++;
    const placement = await generateRoomPlacement(
      c.context,
      composition.plan,
      graph.plan,
    );
    if (placement.status !== "success") {
      failures[`placement:${placement.status}`] =
        (failures[`placement:${placement.status}`] ?? 0) + 1;
      continue;
    }
    placementSuccess++;
    const v = await validateRoomPlacementPlan(
      c.context,
      composition.plan,
      graph.plan,
      placement.plan,
    );
    assert.equal(v.valid, true, JSON.stringify(v));
    const cells = placement.plan.rooms.flatMap((r) => r.cells);
    assert.equal(new Set(cells.map((p) => `${p.x},${p.y}`)).size, cells.length);
    assert.equal(placement.plan.connections.length, graph.plan.edges.length);
    assert.equal(
      placement.plan.referenceAssignment.length,
      graph.plan.edges.length,
    );
  }
  assert.equal(compositionSuccess, 100, JSON.stringify(failures));
  assert.equal(graphSuccess, 100, JSON.stringify(failures));
  assert.equal(placementSuccess, 100, JSON.stringify(failures));
});
test("compact, balanced and spread-out produce distinct statistical placement tendencies under the same hard settings", async () => {
  const results = new Map<
    string,
    { area: number; distance: number; ratio: number }
  >();
  for (const preference of ["compact", "balanced", "spread-out"] as const) {
    let area = 0,
      distance = 0,
      ratio = 0;
    for (let seed = 0; seed < 24; seed++) {
      const x = await placementFixture((p) => {
          p.scale.roomCount = { min: 7, max: 7 };
          p.scale.maxMapWidthCells = 64;
          p.scale.maxMapHeightCells = 64;
          p.placement.placementPreference = preference;
          p.topology.style = "mixed";
          p.topology.additionalConnectionCount = { min: 1, max: 1 };
          p.limits.maxTotalWorkUnits = 300000;
        }, `preference-${seed}`),
        r = await generateRoomPlacement(x.context, x.composition, x.graph);
      assert.equal(r.status, "success", JSON.stringify(r));
      if (r.status !== "success") throw Error();
      area += r.plan.statistics.occupiedBoundingArea;
      distance += r.plan.statistics.averageConnectionLowerBound;
      ratio += r.plan.statistics.roomOccupancyRatio;
    }
    results.set(preference, { area, distance, ratio });
  }
  assert.ok(results.get("compact")!.area < results.get("balanced")!.area);
  assert.ok(results.get("balanced")!.area < results.get("spread-out")!.area);
  assert.ok(
    results.get("compact")!.distance < results.get("spread-out")!.distance,
  );
  assert.ok(results.get("compact")!.ratio > results.get("spread-out")!.ratio);
});
