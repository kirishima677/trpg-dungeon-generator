import { test } from "node:test";
import assert from "node:assert/strict";
import {
  compositionContext,
  compositionPiece,
  sampleCompositionFixture,
} from "./fixtures/compositionFixture";
import { generateRoomComposition } from "../src/model/generation/composition";
import {
  generateDungeonGraph,
  validateDungeonGraphPlan,
} from "../src/model/generation/graph";
import type { RoomCompositionPlan } from "../src/model/generation/composition";
import type { GenerationContext } from "../src/model/generation/context";
import { buildGenerationContext } from "../src/model/generation/context";
import { createGenerationRecipe } from "../src/model/generation/recipe";
import { settingsOf } from "../src/model/generation/profile";

// Independent test-only oracle: enumerate absent/corridor/secret for every pair,
// check connectivity with repeated reachability and assign ports by brute force.
function oracle(c: GenerationContext, p: RoomCompositionPlan) {
  const n = p.rooms.length,
    pairs: number[][] = [];
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++) pairs.push([a, b]);
  const keys = p.rooms.map((r) => r.key),
    s = c.settings.topology;
  const targets = [...Array(pairs.length + 1).keys()].filter(
    (m) =>
      m - (n - 1) >= s.additionalConnectionCount.min &&
      m - (n - 1) <= s.additionalConnectionCount.max,
  );
  const connected = (edges: number[][]) => {
    const seen = new Set([0]);
    for (let i = 0; i < n; i++)
      for (const [a, b] of edges) {
        if (seen.has(a)) seen.add(b);
        if (seen.has(b)) seen.add(a);
      }
    return seen.size === n;
  };
  const fits = (
    req: string[],
    ports: readonly { connectionTypes: readonly string[] }[],
    used = new Set<number>(),
    i = 0,
  ): boolean =>
    i === req.length ||
    ports.some((port, j) => {
      if (used.has(j) || !port.connectionTypes.includes(req[i])) return false;
      const next = new Set(used);
      next.add(j);
      return fits(req, ports, next, i + 1);
    });
  const edges: { pair: number[]; type: "corridor" | "secret" }[] = [];
  function evaluate() {
    if (
      !targets.includes(edges.length) ||
      !connected(edges.filter((e) => e.type !== "secret").map((e) => e.pair))
    )
      return false;
    for (const r of p.adjacencyRequirements)
      for (const key of r.sourceRoomKeys) {
        const has = edges.some(
          (e) =>
            (keys[e.pair[0]] === key &&
              r.targetRoomKeys.includes(keys[e.pair[1]])) ||
            (keys[e.pair[1]] === key &&
              r.targetRoomKeys.includes(keys[e.pair[0]])),
        );
        if (
          (r.relation === "required" && !has) ||
          (r.relation === "forbidden" && has)
        )
          return false;
      }
    let area = 0;
    for (let a = 0; a < n; a++) {
      const req = edges.filter((e) => e.pair.includes(a)).map((e) => e.type);
      if (req.length > s.maxRoomDegree) return false;
      const pieces = p.rooms[a].pieceCandidates.filter((piece) =>
        piece.variants.some((v) => fits(req, v.connectors)),
      );
      if (!pieces.length) return false;
      area += Math.min(...pieces.map((p) => p.occupiedCellCount));
    }
    return (
      area <=
      Math.min(
        c.settings.scale.maxTotalOccupiedRoomCells ?? Infinity,
        c.settings.scale.maxMapWidthCells * c.settings.scale.maxMapHeightCells,
      )
    );
  }
  function visit(index: number): boolean {
    if (index === pairs.length) return evaluate();
    if (
      edges.length > Math.max(...targets) ||
      edges.length + pairs.length - index < Math.min(...targets)
    )
      return false;
    if (visit(index + 1)) return true;
    for (const type of ["corridor", "secret"] as const) {
      if (!s.connectionTypeWeights[type]) continue;
      edges.push({ pair: pairs[index], type });
      if (visit(index + 1)) return true;
      edges.pop();
    }
    return false;
  }
  return visit(0);
}
test("tiny graphs (1–5 vertices) agree with independent exhaustive edge/type/port enumeration", async () => {
  let checked = 0;
  for (let n = 1; n <= 5; n++)
    for (const mode of [
      "tree",
      "cycle",
      "required",
      "forbidden",
      "secret",
    ] as const) {
      if (n < 3 && mode === "cycle") continue;
      const context = await compositionContext((p, i) => {
        p.scale.roomCount = { min: n, max: n };
        p.topology.additionalConnectionCount = {
          min: mode === "cycle" ? 1 : 0,
          max: mode === "cycle" ? 1 : 0,
        };
        p.topology.connectionTypeWeights = {
          corridor: 1,
          door: 0,
          secret: mode === "secret" ? 1 : 0,
        };
        p.topology.maxRoomDegree = mode === "tree" ? 2 : 4;
        i.pieces = [compositionPiece("ports", 2, 2, 4)];
        p.roomComposition.defaultRoomThemeWeight = 0;
        p.roomComposition.roomThemeRules = [
          {
            id: "a",
            roomThemeId: "a",
            minCount: Math.ceil(n / 2),
            maxCount: Math.ceil(n / 2),
            weight: 0,
          },
          {
            id: "b",
            roomThemeId: "b",
            minCount: Math.floor(n / 2),
            maxCount: Math.floor(n / 2),
            weight: 0,
          },
        ];
        if (n >= 2 && (mode === "required" || mode === "forbidden"))
          p.roomComposition.adjacencyRules = [
            {
              id: "ab",
              sourceRoomThemeId: "a",
              targetRoomThemeId: "b",
              relation: mode,
            },
          ];
      }, `oracle-${n}-${mode}`);
      const comp = await generateRoomComposition(context);
      if (comp.status !== "success") {
        assert.equal(mode, "forbidden");
        continue;
      }
      const possible = oracle(context, comp.plan),
        graph = await generateDungeonGraph(context, comp.plan);
      checked++;
      if (graph.status === "proven-impossible") assert.equal(possible, false);
      if (possible)
        assert.equal(
          graph.status,
          "success",
          `${n}/${mode}: ${JSON.stringify(graph)}`,
        );
      if (graph.status === "success") {
        assert.equal(possible, true);
        assert.equal(
          (await validateDungeonGraphPlan(context, comp.plan, graph.plan))
            .valid,
          true,
        );
      }
    }
  assert.ok(checked >= 18);
});
test("100 fixed seeds preserve all graph invariants, candidate feasibility and constraints", async () => {
  const input = sampleCompositionFixture();
  input.profileSnapshot.topology.additionalConnectionCount = { min: 0, max: 2 };
  input.effectiveSettings = settingsOf(input.profileSnapshot);
  let success = 0;
  const failures: Record<string, number> = {};
  for (let i = 0; i < 100; i++) {
    const c = await buildGenerationContext(
      await createGenerationRecipe(input, `graph-corpus-${i}`),
    );
    assert.equal(c.status, "ready");
    if (c.status !== "ready") throw Error();
    const comp = await generateRoomComposition(c.context);
    assert.equal(comp.status, "success");
    if (comp.status !== "success") throw Error();
    const graph = await generateDungeonGraph(c.context, comp.plan);
    if (graph.status !== "success") {
      failures[graph.status] = (failures[graph.status] ?? 0) + 1;
      continue;
    }
    success++;
    const v = await validateDungeonGraphPlan(c.context, comp.plan, graph.plan);
    assert.equal(v.valid, true, JSON.stringify(v));
    assert.equal(
      graph.plan.vertices.reduce((s, v) => s + v.degree, 0),
      2 * graph.plan.edges.length,
    );
    assert.equal(graph.plan.statistics.normalConnectedComponentCount, 1);
    assert.ok(
      graph.plan.vertices.every((v) => v.eligiblePieceCandidates.length > 0),
    );
  }
  assert.equal(success, 100, JSON.stringify(failures));
});

test("styles change statistical tendencies while preserving the same hard constraints", async () => {
  const summaries = new Map<
    string,
    {
      leaves: number;
      branches: number;
      maxDegree: number;
      cycles: number;
      diameter: number;
    }
  >();
  for (const style of [
    "linear",
    "branching",
    "loop-rich",
    "hub-and-spoke",
    "mixed",
  ] as const) {
    const summary = {
      leaves: 0,
      branches: 0,
      maxDegree: 0,
      cycles: 0,
      diameter: 0,
    };
    for (let seed = 0; seed < 50; seed++) {
      const context = await compositionContext((p, i) => {
        p.scale.roomCount = { min: 12, max: 12 };
        p.topology.style = style;
        p.topology.maxRoomDegree = 8;
        p.topology.additionalConnectionCount = { min: 0, max: 4 };
        p.topology.branchingPreference = 1;
        p.topology.deadEndPreference = 0.5;
        i.pieces = [compositionPiece("ports", 3, 3, 8)];
        p.roomComposition.adjacencyRules = [];
      }, `style-${seed}`);
      const comp = await generateRoomComposition(context);
      assert.equal(comp.status, "success");
      if (comp.status !== "success") throw Error();
      const g = await generateDungeonGraph(context, comp.plan);
      assert.equal(g.status, "success");
      if (g.status !== "success") throw Error();
      summary.leaves += g.plan.statistics.leafCount;
      summary.branches += g.plan.statistics.branchingVertexCount;
      summary.maxDegree += g.plan.statistics.maxDegree;
      summary.cycles += g.plan.statistics.independentCycleCount;
      summary.diameter += g.plan.statistics.diameter!;
    }
    summaries.set(style, summary);
  }
  assert.ok(
    summaries.get("linear")!.diameter > summaries.get("mixed")!.diameter,
  );
  assert.ok(
    summaries.get("linear")!.branches < summaries.get("branching")!.branches,
  );
  assert.ok(
    summaries.get("loop-rich")!.cycles > summaries.get("mixed")!.cycles,
  );
  assert.ok(
    summaries.get("hub-and-spoke")!.maxDegree >
      summaries.get("linear")!.maxDegree,
  );
});
