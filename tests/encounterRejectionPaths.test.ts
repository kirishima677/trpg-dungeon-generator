import assert from "node:assert/strict";
import { test } from "node:test";
import { encounterLineFixture, generationEntry, generationRole } from "./fixtures/encounterGenerationFixture";
import { generateEncountersAndEntities, validateEncounterEntityPlan } from "../src/model/generation/encounters";
import type { EncounterEntityPlan } from "../src/model/generation/encounters";

function first<T>(rows: readonly T[]): T {
  const value = rows[0];
  assert.ok(value, "valid prefix fixture must have the required first row");
  return value;
}

async function validPrefix(disabled: boolean, expectedSkip?: "unbound-role" | "no-candidate" | "capacity") {
  const x = await encounterLineFixture(1, input => {
    input.profileSnapshot.encounters.enabled = !disabled;
    input.profileSnapshot.contents.generateOptionalContents = false;
    const template = first(input.encounters);
    const extra = generationEntry("extra", "npc", false);
    if (expectedSkip === "capacity") input.profileSnapshot.limits.maxTotalEntities = 1;
    if (expectedSkip === "no-candidate") {
      extra.source = { mode: "selection", selection: {
        mode: "none", includeContentIds: [], excludeContentIds: [], tags: { allOf: [], anyOf: [], noneOf: [] },
      } };
    }
    if (expectedSkip === "unbound-role") {
      input.profileSnapshot.factions.enabled = false;
      template.factionRoles = [generationRole("visitor", "any-faction", false)];
      extra.factionRoleId = "visitor";
    }
    template.entries.push(extra);
  }, disabled ? "rejection-disabled" : "rejection-entries");
  const args = [x.context, x.composition, x.graph, x.placement, x.corridors, x.factions] as const;
  const result = await generateEncountersAndEntities(...args);
  assert.equal(result.status, "success");
  const validate = (plan: EncounterEntityPlan) => validateEncounterEntityPlan(...args, plan);
  const valid = await validate(result.plan);
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.diagnostics, []);
  assert.equal(valid.metrics.randomWords, 0);
  return { plan: result.plan, validate };
}

function removeEntry(plan: EncounterEntityPlan, entryId: string) {
  const entity = plan.entities.find(row =>
    row.origin.kind === "encounter-entry" && row.origin.encounterEntryId === entryId);
  assert.ok(entity);
  const encounter = plan.encounters.find(row => row.entityKeys.includes(entity.key));
  assert.ok(encounter);
  plan.entities = plan.entities.filter(row => row !== entity);
  encounter.entityKeys = encounter.entityKeys.filter(key => key !== entity.key);
  return encounter;
}

type Rejection = {
  name: string;
  change: (plan: EncounterEntityPlan) => void;
  message: string;
  code?: string;
  work: number;
};
const drawCases: readonly Rejection[] = [
  {
    name: "encounter-record",
    change: plan => { first(plan.encounterDecisions).generated = 1; },
    message: "Encounter抽選記録・希望数・実現数が不正です。",
    work: 185,
  },
  {
    name: "encounter-chance",
    change: plan => { first(plan.encounterDecisions).chanceSelected = true; },
    message: "Encounter発生確率・有効設定・希望数に矛盾があります。",
    work: 185,
  },
  {
    name: "optional-record",
    change: plan => { first(plan.optionalDecisions).generated = 1; },
    message: "Optional抽選記録が不正です。",
    work: 191,
  },
  {
    name: "optional-chance",
    change: plan => { first(plan.optionalDecisions).chanceSelected = true; },
    message: "Optionalの発生確率・設定・希望数に矛盾があります。",
    work: 191,
  },
];
const entryCases: readonly Rejection[] = ["guard", "extra"].map(entryId => ({
  name: `missing-${entryId}`,
  change: plan => { removeEntry(plan, entryId); },
  message: "Encounter Entryが欠落しています。",
  code: "ENCOUNTER_REQUIRED_ENTRY_UNRESOLVED",
  work: entryId === "guard" ? 971 : 972,
}));
const skipReasons = ["unbound-role", "no-candidate", "capacity"] as const;
const skipCases: readonly Rejection[] = skipReasons.map(reason => ({
  name: `invalid-skip-${reason}`,
  change: plan => {
    const encounter = removeEntry(plan, "extra");
    plan.skippedEntries.push({ encounterKey: encounter.key, entryId: "extra", reason });
  },
  message: "任意Entryのスキップ理由が不正です。",
  work: reason === "no-candidate" ? 971 : 970,
}));

for (const [disabled, cases] of [[true, drawCases], [false, [...entryCases, ...skipCases]]] as const) {
  for (const row of cases) {
    test(`valid-prefix: ${row.name}`, async () => {
      const { plan, validate } = await validPrefix(disabled);
      if (disabled) {
        assert.equal(plan.encounters.length, 0);
        assert.equal(plan.entities.length, 0);
      } else {
        assert.deepEqual(plan.skippedEntries, []);
        assert.equal(plan.entities.length, 2);
      }
      const changed = structuredClone(plan);
      row.change(changed);
      const actual = await validate(changed);
      assert.equal(actual.valid, false);
      assert.deepEqual(actual.diagnostics.map(({ code, message, state, severity }) =>
        ({ code, message, state, severity })), [{
        code: row.code ?? "ENCOUNTER_ENTITY_PLAN_INVALID",
        message: row.message,
        state: "INVALID",
        severity: "error",
      }]);
      assert.equal(actual.metrics.randomWords, 0);
      assert.equal(actual.metrics.workUnits, row.work);
    });
  }
}

test("valid-prefix: real optional Skip records remain accepted at the role, candidate and capacity boundaries", async () => {
  for (const reason of skipReasons) {
    const { plan } = await validPrefix(false, reason);
    assert.equal(plan.entities.length, 1);
    assert.deepEqual(plan.skippedEntries.map(row => [row.entryId, row.reason]), [["extra", reason]]);
  }
});
