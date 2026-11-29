import assert from "node:assert/strict";
import { test } from "node:test";
import {
  compositionContext,
  compositionPiece,
} from "./fixtures/compositionFixture";
import {
  generateRoomComposition,
  validateRoomCompositionPlan,
  COMPOSITION_LIMITS,
} from "../src/model/generation/composition";
import { createGenerationWorkBudget } from "../src/model/generation/workBudget";

test("backtracking restores weighted rooms, forced dependency rooms and counters without refunding work", async () => {
  const c = await compositionContext((p, s) => {
    p.roomComposition.defaultRoomThemeWeight = 0;
    p.roomComposition.roomThemeRules = [
      { id: "ra", roomThemeId: "a", minCount: 0, maxCount: 2, weight: 1000000 },
      { id: "rb", roomThemeId: "b", minCount: 0, maxCount: 2, weight: 0 },
      { id: "rc", roomThemeId: "c", minCount: 0, maxCount: 3, weight: 1 },
    ];
    p.roomComposition.adjacencyRules = [
      {
        id: "ab",
        sourceRoomThemeId: "a",
        targetRoomThemeId: "b",
        relation: "required",
      },
      {
        id: "ac",
        sourceRoomThemeId: "a",
        targetRoomThemeId: "c",
        relation: "forbidden",
      },
      {
        id: "bc",
        sourceRoomThemeId: "b",
        targetRoomThemeId: "c",
        relation: "forbidden",
      },
    ];
    s.pieces = [
      compositionPiece("one", 1, 1, 1),
      compositionPiece("four", 1, 1, 4),
    ];
    s.roomThemes[1].pieceSelection = {
      mode: "explicit",
      includePieceIds: ["one"],
      excludePieceIds: [],
      tags: { allOf: [], anyOf: [], noneOf: [] },
    };
  }, "restore-dependencies");
  const r = await generateRoomComposition(c);
  assert.equal(r.status, "success", JSON.stringify(r));
  if (r.status !== "success") return;
  assert.ok(r.metrics.backtrackSteps > 0);
  assert.ok(r.metrics.prunedBranches > 0);
  assert.equal(
    r.plan.rooms.every((r) => r.roomThemeId === "c"),
    true,
  );
  assert.equal(r.plan.statistics.adjacencyRequiredRoomCount, 0);
  assert.equal(validateRoomCompositionPlan(c, r.plan).valid, true);
  assert.ok(r.metrics.workUnits > r.metrics.searchNodes);
});
const exhausted = () =>
  compositionContext((p) => {
    p.limits.maxCompositionAttempts = 3;
    p.roomComposition.defaultRoomThemeWeight = 0;
    p.roomComposition.roomThemeRules = [
      { id: "ra", roomThemeId: "a", minCount: 0, maxCount: 1, weight: 1 },
      { id: "rb", roomThemeId: "b", minCount: 0, maxCount: 2, weight: 0 },
    ];
    p.roomComposition.adjacencyRules = [
      {
        id: "ab",
        sourceRoomThemeId: "a",
        targetRoomThemeId: "b",
        relation: "required",
      },
    ];
  });
test("attempt exhaustion is not a mathematical impossibility proof and retry limits are exact", async () => {
  const c = await exhausted(),
    r = await generateRoomComposition(c, { attemptIndex: 10 });
  assert.equal(r.status, "search-exhausted");
  assert.equal(r.metrics.attempts, 3);
  assert.equal(r.metrics.backtrackSteps, 3);
  assert.ok(!("plan" in r));
  assert.ok(
    r.diagnostics.some(
      (d) =>
        d.code === "COMPOSITION_ATTEMPT_LIMIT" && d.state === "NOT_EVALUATED",
    ),
  );
  assert.deepEqual(await generateRoomComposition(c, { attemptIndex: 10 }), r);
});
test("equivalent failed count states are memoized without changing hard constraints", async () => {
  const c = await compositionContext((p) => {
    p.scale.roomCount = { min: 4, max: 4 };
    p.roomComposition.roomThemeRules = [
      { id: "ra", roomThemeId: "a", minCount: 0, maxCount: 4, weight: 1000000 },
      { id: "rb", roomThemeId: "b", minCount: 0, maxCount: 4, weight: 1 },
      { id: "rc", roomThemeId: "c", minCount: 0, maxCount: 4, weight: 1 },
    ];
    p.roomComposition.adjacencyRules = ["a", "b", "c"].map(
      (targetRoomThemeId) => ({
        id: `no-a-${targetRoomThemeId}`,
        sourceRoomThemeId: "a",
        targetRoomThemeId,
        relation: "forbidden",
      }),
    );
  }, "memo-counts");
  const r = await generateRoomComposition(c);
  assert.equal(r.status, "success", JSON.stringify(r));
  if (r.status !== "success") return;
  assert.ok(r.metrics.memoHits > 0);
  assert.equal(
    r.plan.rooms.some((r) => r.roomThemeId === "a"),
    false,
  );
  assert.equal(validateRoomCompositionPlan(c, r.plan).valid, true);
});
test("backtrack and local work limits stop generation and return no partial Plan", async () => {
  const base = await exhausted();
  const recipe = structuredClone(base.recipe);
  recipe.inputSnapshot.profileSnapshot.limits.maxBacktrackSteps = 1;
  recipe.inputSnapshot.effectiveSettings.limits.maxBacktrackSteps = 1;
  const { createGenerationRecipe } = await import(
      "../src/model/generation/recipe"
    ),
    { buildGenerationContext } = await import(
      "../src/model/generation/context"
    );
  const c = await buildGenerationContext(
    await createGenerationRecipe(recipe.inputSnapshot, recipe.seed),
  );
  assert.equal(c.status, "ready");
  if (c.status !== "ready") return;
  const r = await generateRoomComposition(c.context);
  assert.equal(r.status, "budget-exceeded");
  assert.equal(r.metrics.backtrackSteps, 1);
  assert.ok(
    r.diagnostics.some((d) => d.code === "COMPOSITION_BACKTRACK_LIMIT"),
  );
  const tiny = await compositionContext((p) => {
    p.limits.maxTotalWorkUnits = 1;
  });
  const small = await generateRoomComposition(tiny);
  assert.equal(small.status, "budget-exceeded");
  assert.equal(small.metrics.workUnits, 1);
});
test("cooperative cancellation is checked during candidate evaluation", async () => {
  const c = await compositionContext();
  let checks = 0;
  const r = await generateRoomComposition(c, {
    signal: {
      get aborted() {
        return ++checks > 30;
      },
    },
  });
  assert.equal(r.status, "cancelled");
  assert.ok(r.metrics.workUnits > 0);
  assert.ok(!("plan" in r));
});
test("successful retry indices replay independently and the highest safe index is supported", async () => {
  let found = false;
  for (let seed = 0; seed < 32 && !found; seed++) {
    const c = await compositionContext((p) => {
      p.scale.roomCount = { min: 2, max: 3 };
      p.limits.maxCompositionAttempts = 3;
      p.roomComposition.defaultRoomThemeWeight = 0;
      p.roomComposition.roomThemeRules = [
        { id: "ra", roomThemeId: "a", minCount: 0, maxCount: 1, weight: 1 },
        { id: "rb", roomThemeId: "b", minCount: 0, maxCount: 2, weight: 0 },
      ];
      p.roomComposition.adjacencyRules = [
        {
          id: "ab",
          sourceRoomThemeId: "a",
          targetRoomThemeId: "b",
          relation: "required",
        },
      ];
    }, `retry-${seed}`);
    const r = await generateRoomComposition(c);
    if (r.status !== "success" || r.metrics.attempts < 2) continue;
    found = true;
    const replay = await generateRoomComposition(c, {
      attemptIndex: r.plan.execution.attemptIndex,
    });
    assert.equal(replay.status, "success");
    if (replay.status === "success") assert.deepEqual(replay.plan, r.plan);
  }
  assert.equal(found, true);
  const c = await compositionContext(),
    high = await generateRoomComposition(c, {
      attemptIndex: Number.MAX_SAFE_INTEGER,
    });
  assert.equal(high.status, "success");
  if (high.status === "success") {
    assert.equal(high.plan.execution.attemptIndex, Number.MAX_SAFE_INTEGER);
    assert.equal(validateRoomCompositionPlan(c, high.plan).valid, true);
  }
  assert.equal(
    (
      await generateRoomComposition(c, {
        attemptIndex: Number.MAX_SAFE_INTEGER + 1,
      })
    ).status,
    "invalid-input",
  );
});
test("optional warnings are bounded and the terminal budget diagnostic is retained", async () => {
  const c = await compositionContext((p, s) => {
    const base = s.roomThemes[0];
    s.roomThemes = Array.from({ length: 150 }, (_, i) => ({
      ...structuredClone(base),
      id: `theme-${i}`,
    }));
    p.scale.roomCount = { min: 1, max: 1 };
  });
  const r = await generateRoomComposition(c, {
    budget: createGenerationWorkBudget(30),
  });
  assert.ok(r.diagnostics.length <= COMPOSITION_LIMITS.diagnostics);
  assert.equal(r.status, "budget-exceeded");
  assert.ok(
    r.diagnostics.some((d) => d.code === "COMPOSITION_WORK_BUDGET_EXCEEDED"),
  );
});
