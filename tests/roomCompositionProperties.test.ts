import assert from "node:assert/strict";
import { test } from "node:test";
import {
  compositionFixture,
  compositionPiece,
  sampleCompositionFixture,
} from "./fixtures/compositionFixture";
import { settingsOf } from "../src/model/generation/profile";
import type { GenerationInputSnapshot } from "../src/model/generation/snapshot";
import { createGenerationRecipe } from "../src/model/generation/recipe";
import { buildGenerationContext } from "../src/model/generation/context";
import {
  generateRoomComposition,
  validateRoomCompositionPlan,
} from "../src/model/generation/composition";
import { canonicalSerialize } from "../src/model/generation/canonical";

/** Independent tiny graph oracle. It enumerates count vectors and actual edge
 * subsets; it does not import production candidates, closure or feasibility. */
function hasGraphWitness(
  input: GenerationInputSnapshot,
  degree: number,
): boolean {
  const p = input.profileSnapshot,
    n = p.scale.roomCount.min,
    k = input.roomThemes.length,
    ids = input.roomThemes.map((t) => t.id),
    rules = p.roomComposition.roomThemeRules;
  const mins = ids.map(
      (id) => rules.find((r) => r.roomThemeId === id)?.minCount ?? 0,
    ),
    maxs = ids.map(
      (id) => rules.find((r) => r.roomThemeId === id)?.maxCount ?? n,
    ),
    weights = ids.map(
      (id) =>
        rules.find((r) => r.roomThemeId === id)?.weight ??
        p.roomComposition.defaultRoomThemeWeight,
    );
  const counts: number[] = [];
  function examine(): boolean {
    const reachable = new Set(
      ids.filter((_, i) => counts[i] > 0 && (weights[i] > 0 || mins[i] > 0)),
    );
    let changed = true;
    while (changed) {
      changed = false;
      for (const r of p.roomComposition.adjacencyRules)
        if (
          r.relation === "required" &&
          reachable.has(r.sourceRoomThemeId) &&
          !reachable.has(r.targetRoomThemeId)
        ) {
          reachable.add(r.targetRoomThemeId);
          changed = true;
        }
    }
    if (counts.some((c, i) => c > 0 && !reachable.has(ids[i]))) return false;
    const rooms = counts.flatMap(
        (count, i) => Array(count).fill(ids[i]) as string[],
      ),
      edges: [number, number][] = [];
    for (let a = 0; a < n; a++)
      for (let b = a + 1; b < n; b++)
        if (
          !p.roomComposition.adjacencyRules.some(
            (r) =>
              r.relation === "forbidden" &&
              ((r.sourceRoomThemeId === rooms[a] &&
                r.targetRoomThemeId === rooms[b]) ||
                (r.sourceRoomThemeId === rooms[b] &&
                  r.targetRoomThemeId === rooms[a])),
          )
        )
          edges.push([a, b]);
    for (let mask = 0; mask < 2 ** edges.length; mask++) {
      const chosen = edges.filter((_, i) => (mask & (1 << i)) !== 0),
        extra = chosen.length - (n - 1);
      if (
        extra < p.topology.additionalConnectionCount.min ||
        extra > p.topology.additionalConnectionCount.max
      )
        continue;
      const neighbors = Array.from({ length: n }, () => new Set<number>());
      for (const [a, b] of chosen) {
        neighbors[a].add(b);
        neighbors[b].add(a);
      }
      if (neighbors.some((ns) => ns.size > degree)) continue;
      const seen = new Set([0]),
        queue = [0];
      for (let i = 0; i < queue.length; i++)
        for (const next of neighbors[queue[i]])
          if (!seen.has(next)) {
            seen.add(next);
            queue.push(next);
          }
      if (seen.size !== n) continue;
      if (
        p.roomComposition.adjacencyRules.some(
          (r) =>
            r.relation === "required" &&
            rooms.some(
              (theme, i) =>
                theme === r.sourceRoomThemeId &&
                ![...neighbors[i]].some(
                  (j) => rooms[j] === r.targetRoomThemeId,
                ),
            ),
        )
      )
        continue;
      return true;
    }
    return false;
  }
  function visit(i: number, left: number): boolean {
    if (i === k) return left === 0 && examine();
    for (let c = mins[i]; c <= Math.min(maxs[i], left); c++) {
      counts[i] = c;
      if (visit(i + 1, left - c)) return true;
    }
    return false;
  }
  return visit(0, n);
}
test("360 tiny count/graph enumerations find no false impossibility proof", async (t) => {
  const configurations = [
    [],
    [["a", "b", "required"]],
    [
      ["a", "b", "required"],
      ["b", "a", "required"],
    ],
    [["a", "a", "required"]],
    [
      ["a", "b", "required"],
      ["a", "b", "forbidden"],
    ],
    [
      ["a", "b", "forbidden"],
      ["b", "c", "forbidden"],
    ],
    [
      ["a", "b", "required"],
      ["b", "c", "required"],
    ],
    [
      ["a", "b", "required"],
      ["c", "b", "required"],
    ],
    [
      ["a", "b", "required"],
      ["a", "c", "forbidden"],
      ["b", "c", "forbidden"],
    ],
    [["a", "a", "forbidden"]],
    [
      ["a", "a", "required"],
      ["a", "a", "forbidden"],
    ],
    [
      ["a", "a", "required"],
      ["a", "b", "required"],
    ],
  ] as const;
  let cases = 0,
    proofs = 0,
    witnesses = 0;
  for (const n of [1, 2, 3, 4, 5])
    for (const degree of [1, 2, 3])
      for (const k of [2, 3])
        for (let config = 0; config < configurations.length; config++) {
          cases++;
          const input = compositionFixture(),
            p = input.profileSnapshot;
          input.roomThemes = input.roomThemes.slice(0, k);
          input.pieces = [compositionPiece("oracle", 1, 1, degree)];
          p.scale.roomCount = { min: n, max: n };
          p.topology.maxRoomDegree = 3;
          p.topology.additionalConnectionCount = {
            min: config % 4 === 2 && n > 2 ? 1 : 0,
            max: config % 4 === 2 && n > 2 ? 2 : 1,
          };
          p.limits.maxCompositionAttempts = 2;
          p.limits.maxTotalWorkUnits = 1_000_000;
          p.roomComposition.roomThemeRules = input.roomThemes.map((t, i) => ({
            id: `rule-${t.id}`,
            roomThemeId: t.id,
            minCount: i === 0 && config % 3 === 0 ? 1 : 0,
            maxCount: i === 1 && n > 1 && config % 4 === 0 ? n - 1 : n,
            weight: i === 1 && config % 2 === 1 ? 0 : 1,
          }));
          p.roomComposition.adjacencyRules = configurations[config]
            .filter(
              (r) =>
                input.roomThemes.some((t) => t.id === r[0]) &&
                input.roomThemes.some((t) => t.id === r[1]),
            )
            .map(([sourceRoomThemeId, targetRoomThemeId, relation], i) => ({
              id: `adj-${i}`,
              sourceRoomThemeId,
              targetRoomThemeId,
              relation,
            }));
          input.effectiveSettings = settingsOf(p);
          const witness = hasGraphWitness(input, degree);
          if (witness) witnesses++;
          const prepared = await buildGenerationContext(
            await createGenerationRecipe(input, `oracle-${cases}`),
          );
          if (prepared.status !== "ready") {
            assert.equal(witness, false, `preparation false proof ${cases}`);
            continue;
          }
          const result = await generateRoomComposition(prepared.context);
          assert.notEqual(
            result.status,
            "invalid-input",
            JSON.stringify({ cases, result }),
          );
          assert.notEqual(result.status, "budget-exceeded");
          if (result.status === "proven-impossible") {
            proofs++;
            assert.equal(
              witness,
              false,
              `composition false proof ${cases}: ${JSON.stringify(p)}`,
            );
          }
          if (result.status === "success")
            assert.equal(
              validateRoomCompositionPlan(prepared.context, result.plan).valid,
              true,
              `Plan ${cases}`,
            );
        }
  assert.equal(cases, 360);
  assert.ok(proofs > 0);
  assert.ok(witnesses > 0);
  t.diagnostic(JSON.stringify({ cases, proofs, witnesses }));
});
test("256 fixed sample Seeds preserve all Plan invariants and report repeatable generation metrics", async (t) => {
  let successes = 0,
    totalNodes = 0,
    totalBacktracks = 0;
  const compositions = new Set<string>();
  const input = sampleCompositionFixture();
  for (let seed = 0; seed < 256; seed++) {
    const prepared = await buildGenerationContext(
      await createGenerationRecipe(input, `sample-${seed}`),
    );
    assert.equal(prepared.status, "ready");
    if (prepared.status !== "ready") continue;
    const result = await generateRoomComposition(prepared.context);
    assert.equal(result.status, "success", JSON.stringify({ seed, result }));
    if (result.status !== "success") continue;
    successes++;
    totalNodes += result.metrics.searchNodes;
    totalBacktracks += result.metrics.backtrackSteps;
    assert.equal(
      validateRoomCompositionPlan(prepared.context, result.plan).valid,
      true,
    );
    assert.ok(result.plan.roomCount >= 5 && result.plan.roomCount <= 10);
    assert.ok(
      result.metrics.workUnits <=
        prepared.context.settings.limits.maxTotalWorkUnits,
    );
    assert.ok(
      result.metrics.backtrackSteps <=
        prepared.context.settings.limits.maxBacktrackSteps,
    );
    compositions.add(
      canonicalSerialize(result.plan.statistics.roomThemeCounts),
    );
  }
  assert.equal(successes, 256);
  assert.ok(compositions.size > 10);
  assert.ok(totalNodes > 0);
  assert.ok(totalBacktracks >= 0);
  t.diagnostic(
    JSON.stringify({
      successes,
      averageNodes: totalNodes / 256,
      averageBacktracks: totalBacktracks / 256,
      distinctCompositions: compositions.size,
    }),
  );
});
test("512 fixed Seeds produce the unconstrained 60:30:10 selection distribution", async (t) => {
  const input = compositionFixture(),
    p = input.profileSnapshot;
  p.scale.roomCount = { min: 10, max: 10 };
  p.roomComposition.roomThemeRules = ["a", "b", "c"].map((roomThemeId, i) => ({
    id: `r-${i}`,
    roomThemeId,
    minCount: 0,
    maxCount: 10,
    weight: [60, 30, 10][i],
  }));
  input.effectiveSettings = settingsOf(p);
  const counts = new Map<string, number>([
    ["a", 0],
    ["b", 0],
    ["c", 0],
  ]);
  for (let i = 0; i < 512; i++) {
    const prepared = await buildGenerationContext(
      await createGenerationRecipe(input, `weighted-${i}`),
    );
    assert.equal(prepared.status, "ready");
    if (prepared.status !== "ready") continue;
    const result = await generateRoomComposition(prepared.context);
    assert.equal(result.status, "success");
    if (result.status !== "success") continue;
    for (const row of result.plan.statistics.roomThemeCounts)
      counts.set(row.roomThemeId!, counts.get(row.roomThemeId!)! + row.count);
  }
  assert.equal(
    [...counts.values()].reduce((a, b) => a + b),
    5120,
  );
  t.diagnostic(JSON.stringify({ weightedDrawCounts: [...counts] }));
  for (const [id, expected] of [
    ["a", 0.6],
    ["b", 0.3],
    ["c", 0.1],
  ] as const)
    assert.ok(
      Math.abs(counts.get(id)! / 5120 - expected) < 0.04,
      JSON.stringify([...counts]),
    );
});
test("library ordering and later source edits do not change an already prepared Context", async () => {
  const input = sampleCompositionFixture(),
    recipe = await createGenerationRecipe(input, "ordering"),
    first = await buildGenerationContext(recipe);
  assert.equal(first.status, "ready");
  if (first.status !== "ready") return;
  const reversed = structuredClone(input);
  reversed.pieces.reverse();
  reversed.roomThemes.reverse();
  reversed.contents.reverse();
  reversed.profileSnapshot.roomComposition.roomThemeRules.reverse();
  reversed.effectiveSettings = settingsOf(reversed.profileSnapshot);
  const second = await buildGenerationContext(
    await createGenerationRecipe(reversed, "ordering"),
  );
  assert.equal(second.status, "ready");
  if (second.status !== "ready") return;
  const a = await generateRoomComposition(first.context);
  assert.deepEqual(await generateRoomComposition(second.context), a);
  input.roomThemes = [];
  input.pieces = [];
  input.profileSnapshot.name = "modified";
  assert.deepEqual(await generateRoomComposition(first.context), a);
});
