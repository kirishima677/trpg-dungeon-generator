import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { bareExplorationInput } from "./fixtures/scenarioFixture";
import { integratedContext } from "./fixtures/integratedGenerationFixture";
import { generateDungeon } from "../src/model/generation/integrated";
test("fresh processes generate castle, ruins and bare Documents without React, Store, DOM or IndexedDB, with identical Recipe replay", () => {
  for (const flags of [[], ["--ruins"], ["--empty"]]) {
    const r = JSON.parse(
      execFileSync(
        process.execPath,
        ["--import", "tsx", "scripts/integrated-generation-smoke.ts", ...flags],
        {
          cwd: new URL("..", import.meta.url),
          encoding: "utf8",
          timeout: 30000,
        },
      ),
    );
    assert.equal(r.status, "success");
    assert.equal(r.recipeReplay, true);
    assert.equal(r.documentRoundTrip, true);
    assert.equal(r.stages, 10);
    assert.deepEqual(r.environment, {
      React: false,
      Zustand: false,
      IndexedDB: false,
    });
  }
});
test("all seven generators succeeding with insufficient final validation budget never returns an Integrated Plan", async () => {
  const input = await bareExplorationInput();
  input.profileSnapshot.limits.maxTotalWorkUnits = 4200;
  const c = await integratedContext(input, "empty-0"),
    r = await generateDungeon(c);
  assert.equal(r.status, "budget-exceeded", JSON.stringify(r));
  assert.equal("plan" in r, false);
  assert.equal(r.report.stages.filter((s) => s.status === "success").length, 7);
  assert.equal(r.report.stages.at(-1)!.stage, "integrated-validation");
  assert.ok(
    r.report.diagnostics.some(
      (d) => d.code === "GENERATION_VALIDATION_BUDGET_EXCEEDED",
    ),
  );
  assert.ok(r.report.budget.used <= 4200);
});
