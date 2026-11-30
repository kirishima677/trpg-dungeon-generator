import { test } from "node:test";
import assert from "node:assert/strict";
import { bareExplorationInput } from "./fixtures/scenarioFixture";
import { integratedContext } from "./fixtures/integratedGenerationFixture";
import {
  createGenerationWorkBudget,
  createGenerationWorkBudgetView,
} from "../src/model/generation/workBudget";
import {
  IntegratedRun,
  IntegratedStop,
  generationIdentity,
} from "../src/model/generation/integrated/runtime";
import { executePipeline } from "../src/model/generation/integrated/pipeline";
import { GENERATION_STAGES } from "../src/model/generation/integrated";
import {
  DEFAULT_PIPELINE_POLICY,
  retryTarget,
  nextAttempt,
} from "../src/model/generation/integrated/retry";
import { GenerationCheckpoints } from "../src/model/generation/integrated/checkpoints";
import type {
  GeneratorStage,
  StageExecutor,
  StageAdapterResult,
  StagePlan,
  IntegratedGenerationOptions,
} from "../src/model/generation/integrated/types";
test("diagnostic suppression retains the terminal reason even after a hundred upstream warnings", async () => {
  const r = await run();
  for (let n = 0; n < 100; n++)
    r.diagnostic({
      code: `warning-${n}`,
      severity: "warning",
      category: "condition",
      stage: "integrated-generation",
      state: "NOT_EVALUATED",
      message: "warning",
    });
  r.diagnostic(
    {
      code: "TERMINAL",
      severity: "error",
      category: "condition",
      stage: "integrated-generation",
      state: "NOT_EVALUATED",
      message: "failure",
    },
    true,
  );
  assert.equal(r.report.diagnostics.length, 100);
  assert.equal(r.report.diagnostics.at(-1)!.code, "TERMINAL");
  assert.equal(r.report.suppressedDiagnostics, 1);
});
async function run(options: IntegratedGenerationOptions = {}) {
  const context = await integratedContext(
    await bareExplorationInput(),
    "control",
  );
  const r = new IntegratedRun(context, options);
  r.report.recipeIdentity = await generationIdentity(context.recipe, (u) =>
    r.tick(u),
  );
  return r;
}
const ok = (stage: GeneratorStage, attempt: number): StageAdapterResult => ({
  status: "success",
  plan: { stage, attempt } as unknown as StagePlan,
  diagnostics: [],
  metrics: { workUnits: 5 },
});
const failure = (
  status:
    | "search-exhausted"
    | "proven-impossible"
    | "invalid-input"
    | "budget-exceeded"
    | "cancelled" = "search-exhausted",
): StageAdapterResult => ({
  status,
  diagnostics: [],
  metrics: { workUnits: 5 },
});
test("branded stage budget views charge a parent exactly once, reject atomically and never refund discarded branches", () => {
  const root = createGenerationWorkBudget(20),
    a = createGenerationWorkBudgetView(root, 8),
    b = createGenerationWorkBudgetView(root, 30),
    nested = createGenerationWorkBudgetView(a, 5);
  assert.equal(nested.consume(5), true);
  assert.equal(a.used, 5);
  assert.equal(root.used, 5);
  assert.equal(nested.consume(1), false);
  assert.equal(root.used, 5);
  assert.equal(a.consume(4), false);
  assert.equal(a.consume(3), true);
  assert.equal(b.consume(12), true);
  assert.equal(root.used, 20);
  assert.equal(b.remaining, 0);
  assert.equal(b.consume(1), false);
  assert.throws(() => a.consume(-1));
  assert.throws(() => createGenerationWorkBudgetView({} as never, 2));
});
test("explicit pipeline runs in order with immutable successful inputs and a bounded current checkpoint prefix", async () => {
  const r = await run(),
    calls: GeneratorStage[] = [];
  const adapter: StageExecutor = async (stage, _c, p, o) => {
    assert.deepEqual(
      Object.keys(p),
      GENERATION_STAGES.slice(0, GENERATION_STAGES.indexOf(stage)),
    );
    for (const v of Object.values(p)) assert.ok(Object.isFrozen(v));
    calls.push(stage);
    assert.equal(o.budget.consume(5), true);
    return ok(stage, o.attemptIndex);
  };
  const plans = await executePipeline(r, adapter);
  assert.deepEqual(calls, GENERATION_STAGES);
  assert.equal(Object.keys(plans).length, 7);
  assert.equal(r.report.retries.length, 0);
  assert.equal(
    r.report.stages.reduce((n, s) => n + s.consumedWorkUnits, 0),
    35,
  );
  assert.ok(r.budget.used > 35);
});
test("same-stage and upstream retry transitions preserve the prefix and discard every stale descendant", async () => {
  for (const [failed, target, impossible] of [
    ["routing", "routing", false],
    ["routing", "placement", true],
    ["placement", "graph", true],
    ["graph", "composition", true],
    ["faction", "faction", false],
    ["encounter-entity", "faction", true],
    ["scenario", "scenario", false],
  ] as const) {
    const r = await run(),
      calls: { stage: GeneratorStage; attempt: number; prefix: object }[] = [],
      first = new Map<GeneratorStage, StagePlan>();
    let failedOnce = false;
    const adapter: StageExecutor = async (stage, _c, p, o) => {
      o.budget.consume(5);
      calls.push({ stage, attempt: o.attemptIndex, prefix: p });
      if (stage === failed && !failedOnce) {
        failedOnce = true;
        return failure(impossible ? "proven-impossible" : "search-exhausted");
      }
      const result = ok(stage, o.attemptIndex);
      if (result.status === "success" && !first.has(stage))
        first.set(stage, result.plan);
      return result;
    };
    await executePipeline(r, adapter);
    assert.equal(r.report.retries.length, 1);
    const retry = r.report.retries[0];
    assert.equal(retry.retryStage, target);
    assert.deepEqual(
      retry.invalidatedStages,
      GENERATION_STAGES.slice(GENERATION_STAGES.indexOf(target)),
    );
    assert.equal(retry.nextAttempt[target], 1);
    for (const s of GENERATION_STAGES.slice(
      GENERATION_STAGES.indexOf(target) + 1,
    ))
      assert.equal(retry.nextAttempt[s], 0);
    const restarted = calls.find((c) => c.stage === target && c.attempt === 1)!;
    assert.ok(restarted);
    assert.deepEqual(
      Object.keys(restarted.prefix),
      GENERATION_STAGES.slice(0, GENERATION_STAGES.indexOf(target)),
    );
    for (const s of Object.keys(restarted.prefix) as GeneratorStage[])
      assert.equal(restarted.prefix[s], first.get(s));
  }
});
test("local impossibility is not promoted to Recipe impossibility; invalid input/cancellation and internal exceptions never retry", async () => {
  for (const status of [
    "proven-impossible",
    "invalid-input",
    "cancelled",
  ] as const) {
    const r = await run(),
      policy = {
        ...DEFAULT_PIPELINE_POLICY,
        starts: Object.fromEntries(
          GENERATION_STAGES.map((s) => [s, 1]),
        ) as typeof DEFAULT_PIPELINE_POLICY.starts,
      };
    await assert.rejects(
      () =>
        executePipeline(
          r,
          async (s, _c, _p, o) => {
            o.budget.consume(5);
            return s === "routing" ? failure(status) : ok(s, 0);
          },
          policy,
        ),
      (e: unknown) =>
        e instanceof IntegratedStop &&
        e.status ===
          (status === "proven-impossible" ? "search-exhausted" : status),
    );
    assert.equal(r.report.retries.length, 0);
  }
  const r = await run();
  await assert.rejects(
    () =>
      executePipeline(r, async () => {
        throw Error("adapter defect");
      }),
    (e: unknown) =>
      e instanceof IntegratedStop && e.status === "validation-failed",
  );
});
test("progress observers receive frozen values and cannot change decisions, units or Plans when throwing", async () => {
  const events: unknown[] = [],
    observer = await run({
      onProgress: (e) => {
        events.push(e);
        assert.ok(Object.isFrozen(e));
        assert.ok(Object.isFrozen(e.attemptPath));
        throw Error("observer");
      },
    }),
    plain = await run(),
    adapter: StageExecutor = async (s, _c, _p, o) => {
      o.budget.consume(5);
      return ok(s, o.attemptIndex);
    };
  assert.deepEqual(
    await executePipeline(observer, adapter),
    await executePipeline(plain, adapter),
  );
  assert.equal(observer.budget.used, plain.budget.used);
  assert.deepEqual(observer.report.stages, plain.report.stages);
  assert.equal(events.length, 14);
  assert.equal(observer.report.observerErrors, 14);
});
test("shared limits, per-stage limits, cancellation and orchestration invocation caps cannot yield a partial success", async () => {
  const root = createGenerationWorkBudget(80),
    r = await run({ budget: root });
  await assert.rejects(
    () =>
      executePipeline(r, async (s, _c, _p, o) => {
        if (!o.budget.consume(50)) return failure("budget-exceeded");
        return ok(s, 0);
      }),
    (e: unknown) =>
      e instanceof IntegratedStop && e.status === "budget-exceeded",
  );
  assert.ok(root.used <= 80);
  let aborted = false;
  const c = await run({
    signal: {
      get aborted() {
        return aborted;
      },
    },
  });
  await assert.rejects(
    () =>
      executePipeline(c, async (s, _c, _p, o) => {
        o.budget.consume(5);
        aborted = s === "placement";
        return ok(s, 0);
      }),
    (e: unknown) => e instanceof IntegratedStop && e.status === "cancelled",
  );
  assert.ok(!c.report.stages.some((s) => s.stage === "routing"));
  const limited = await run();
  await assert.rejects(
    () =>
      executePipeline(limited, async () => failure(), {
        ...DEFAULT_PIPELINE_POLICY,
        maxInvocations: 2,
        starts: { ...DEFAULT_PIPELINE_POLICY.starts, composition: 4 },
      }),
    (e: unknown) =>
      e instanceof IntegratedStop && e.code === "GENERATION_RETRY_LIMIT",
  );
  assert.equal(limited.report.stages.length, 2);
});
test("checkpoint certificates reject different recipes, versions, inputs and incomplete prefixes, retaining at most seven Plans", async () => {
  const a = new GenerationCheckpoints("recipe-a"),
    b = new GenerationCheckpoints("recipe-b");
  let identity = await a.inputIdentity("composition");
  await a.put("composition", identity, ok("composition", 0).plan!);
  const c = a.get("composition", identity);
  assert.throws(() => b.assert(c));
  assert.throws(() => a.assert({ ...c, version: "bad" }));
  assert.throws(() => a.get("composition", "wrong"));
  assert.throws(() => a.assert({ ...c, validated: false } as never));
  for (const s of GENERATION_STAGES.slice(1)) {
    identity = await a.inputIdentity(s);
    await a.put(s, identity, ok(s, 0).plan!);
  }
  assert.equal(a.size, 7);
  a.invalidate("placement");
  assert.equal(a.size, 2);
  assert.throws(() => a.get("routing", "x"));
  assert.throws(() => a.inputIdentity("scenario"));
});
test("retry advice is bounded by the hierarchy and reset child indices retain distinct upstream execution paths", () => {
  const path = Object.fromEntries(
      GENERATION_STAGES.map((s) => [s, 0]),
    ) as ReturnType<typeof nextAttempt>,
    r = failure("search-exhausted");
  r.diagnostics = [
    {
      code: "x",
      severity: "error",
      category: "condition",
      stage: "scenario-generation",
      state: "NOT_EVALUATED",
      message: "x",
      context: { retryRecommendation: "retry-faction" },
    },
  ];
  assert.deepEqual(
    retryTarget("scenario", r as never, path, DEFAULT_PIPELINE_POLICY),
    { target: "faction", reason: "GENERATION_RETRY_RECOMMENDATION" },
  );
  const next = nextAttempt({ ...path, routing: 1 }, "placement");
  assert.equal(next.placement, 1);
  assert.equal(next.routing, 0);
  assert.notDeepEqual(next, path);
});
