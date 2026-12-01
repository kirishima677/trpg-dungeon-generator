import { generateRoomComposition } from "../src/model/generation/composition";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  encounterLineFixture,
  generationRole,
  generationEntry,
  enableEncounterInput,
} from "./fixtures/encounterGenerationFixture";
import {
  enableFactionInput,
  factionPipeline,
} from "./fixtures/factionGenerationFixture";
import {
  sampleCompositionFixture,
  compositionFixture,
} from "./fixtures/compositionFixture";
import { generateFactionTerritories } from "../src/model/generation/factions";
import {
  generateEncountersAndEntities,
  validateEncounterEntityPlan,
} from "../src/model/generation/encounters";
import type { EncounterEntityPlan } from "../src/model/generation/encounters";
import { buildGenerationContext } from "../src/model/generation/context";
import { createGenerationRecipe } from "../src/model/generation/recipe";
import { settingsOf } from "../src/model/generation/profile";
function oracle(
  domains: number[][],
  members: boolean[],
  hostile: boolean,
  capacity: number,
) {
  const used = new Set<number>();
  let leaves = 0;
  const entries = (index: number): boolean => {
    if (index === domains.length) return true; // Enumerate finite Content and Quantity choices independently (one fixed Definition, quantity 1/2).
    for (const _content of ["content-monster"])
      for (const _quantity of [1, 2]) if (entries(index + 1)) return true;
    return false;
  };
  const roles = (index: number): boolean => {
    if (index === domains.length) {
      leaves++;
      return (
        (!hostile || domains.length < 2) &&
        domains.length <= capacity &&
        entries(0)
      );
    }
    for (const f of domains[index]) {
      if (used.has(f) || !members[f]) continue;
      used.add(f);
      if (roles(index + 1)) return true;
      used.delete(f);
    }
    return false;
  };
  return { possible: roles(0), leaves };
}
function check(p: EncounterEntityPlan) {
  assert.equal(
    new Set(p.encounters.map((e) => e.key)).size,
    p.encounters.length,
  );
  assert.equal(new Set(p.entities.map((e) => e.key)).size, p.entities.length);
  let total = 0;
  for (const e of p.entities) {
    assert.ok(Number.isSafeInteger(e.quantity) && e.quantity > 0);
    total += e.quantity;
    const origin = e.origin;
    if (origin.kind === "encounter-entry") {
      const encounter = p.encounters.find(row => row.key === origin.encounterKey);
      assert.ok(encounter);
      assert.ok(encounter.entityKeys.includes(e.key));
      assert.equal(e.roomKey, encounter.roomKey);
      if (origin.roleId) {
        const binding = encounter.roleBindings.find(row => row.roleId === origin.roleId);
        assert.ok(binding);
        assert.equal(e.factionKey, binding.factionKey);
      }
    }
  }
  assert.equal(p.statistics.totalQuantity, total);
  assert.equal(
    p.statistics.requiredEntityGroupCount +
      p.statistics.encounterEntityGroupCount +
      p.statistics.optionalEntityGroupCount,
    p.entities.length,
  );
  for (const e of p.encounters)
    assert.equal(
      new Set(e.roleBindings.map((b) => b.factionKey)).size,
      e.roleBindings.length,
    );
}
test("tiny exhaustive Role/Content/Quantity/capacity reference agrees with accepted Encounters and safe required-capacity proofs", async (t) => {
  let cases = 0,
    feasible = 0,
    generated = 0;
  for (let n = 1; n <= 3; n++)
    for (let roles = 1; roles <= 3; roles++)
      for (const hostile of [false, true])
        for (const capacity of [1, 2, 3]) {
          const members = Array.from({ length: n }, (_, f) => f % 2 === 0),
            domains = Array.from({ length: roles }, (_, r) =>
              Array.from({ length: n }, (_, f) => f).filter(
                (f) => (r + f) % 3 !== 2,
              ),
            ),
            reference = oracle(domains, members, hostile, capacity),
            x = await encounterLineFixture(
              n,
              (i) => {
                enableFactionInput(i, n);
                enableEncounterInput(i);
                i.factions = i.factions.map((f, k) => ({
                  ...f,
                  memberSelection: {
                    ...f.memberSelection,
                    monster: {
                      ...f.memberSelection.monster,
                      mode: members[k] ? "all" : "none",
                    },
                  },
                }));
                i.profileSnapshot.limits.maxTotalEntities = capacity;
                const template = i.encounters[0];
                template.factionRoles = domains.map((domain, r) => ({
                  ...generationRole(`r-${r}`, "any-faction"),
                  factionSelection: {
                    mode: "explicit",
                    includeFactionIds: domain.map((f) => `faction-def-${f}`),
                    excludeFactionIds: [],
                    tags: { allOf: [], anyOf: [], noneOf: [] },
                  },
                }));
                template.entries = domains.map((_, r) => ({
                  ...generationEntry(`e-${r}`),
                  quantity: { min: 1, max: 2 },
                  factionRoleId: `r-${r}`,
                }));
                if (hostile && roles >= 2)
                  template.factionRelations = [
                    {
                      roleAId: "r-0",
                      roleBId: "r-1",
                      allowedRelations: ["hostile"],
                    },
                  ];
              },
              `oracle-${n}-${roles}-${hostile}-${capacity}`,
            ),
            r = await generateEncountersAndEntities(
              x.context,
              x.composition,
              x.graph,
              x.placement,
              x.corridors,
              x.factions,
            );
          cases++;
          assert.equal(r.status, "success", JSON.stringify(r));
          if (r.status !== "success") throw Error();
          if (reference.possible) {
            feasible++;
            assert.ok(r.plan.encounters.length > 0);
            generated += r.plan.encounters.length;
          } else assert.equal(r.plan.encounters.length, 0);
          for (const e of r.plan.encounters)
            for (const b of e.roleBindings) {
              const role = Number(b.roleId.slice(2)),
                f = Number(
                  x.factions.factions
                    .find((f) => f.key === b.factionKey)!
                    .factionDefinitionId.slice(12),
                );
              assert.ok(domains[role].includes(f) && members[f]);
            }
          check(r.plan);
          assert.equal(
            (
              await validateEncounterEntityPlan(
                x.context,
                x.composition,
                x.graph,
                x.placement,
                x.corridors,
                x.factions,
                r.plan,
              )
            ).valid,
            true,
          );
        }
  // Obvious required-capacity contradiction is rejected by existing upstream preflight before this stage can start.
  const input = compositionFixture();
  enableEncounterInput(input);
  input.profileSnapshot.scale.roomCount = { min: 1, max: 1 };
  input.profileSnapshot.limits.maxTotalEntities = 1;
  for (const theme of input.roomThemes)
    theme.requiredContents = ["a", "b"].map((id) => ({
      id,
      contentId: "content-monster",
      expectedKind: "monster" as const,
      quantity: 1,
      customName: "",
      publicDescription: "",
      gmNotes: "",
      visibility: "gm-only" as const,
    }));
  input.effectiveSettings = settingsOf(input.profileSnapshot);
  const ready = await buildGenerationContext(
    await createGenerationRecipe(input, "required-overflow"),
  );
  assert.equal(ready.status, "ready");
  if (ready.status !== "ready") throw Error();
  const composition = await generateRoomComposition(ready.context);
  assert.equal(composition.status, "proven-impossible");
  assert.equal(cases, 54);
  assert.ok(feasible > 0 && generated > 0);
  t.diagnostic(
    JSON.stringify({
      cases,
      feasible,
      generated,
      requiredCapacityRejectedUpstream: true,
    }),
  );
});
test("prior fixed 100 seed strings report actual Encounter reach separately, and every successful Plan satisfies independent group/origin checks", async (t) => {
  const input = sampleCompositionFixture(),
    p = input.profileSnapshot;
  enableFactionInput(input, 2);
  enableEncounterInput(input);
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
    encounter: 0,
    validated: 0,
    noTemplate: 0,
    failures: {} as Record<string, number>,
  };
  for (let seed = 0; seed < 100; seed++) {
    const x = await factionPipeline(input, `placement-corpus-${seed}`),
      stages = ["composition", "graph", "placement", "routing"];
    for (const [index, stage] of stages.entries())
      if (x.stage === "complete" || stages.indexOf(x.stage) > index)
        counts[stage as "composition"]++;
    if (x.stage !== "complete") {
      const key = `${x.stage}:${x.status}`;
      counts.failures[key] = (counts.failures[key] ?? 0) + 1;
      continue;
    }
    const f = await generateFactionTerritories(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
    );
    if (f.status !== "success") {
      const key = `faction:${f.status}`;
      counts.failures[key] = (counts.failures[key] ?? 0) + 1;
      continue;
    }
    counts.faction++;
    const r = await generateEncountersAndEntities(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
      f.plan,
    );
    if (r.status !== "success") {
      const key = `encounter:${r.status}`;
      counts.failures[key] = (counts.failures[key] ?? 0) + 1;
      assert.notEqual(r.status, "invalid-input", JSON.stringify(r));
      continue;
    }
    counts.encounter++;
    if (r.plan.encounterDecisions.some((d) => d.status === "no-template"))
      counts.noTemplate++;
    check(r.plan);
    assert.equal(
      (
        await validateEncounterEntityPlan(
          x.context,
          x.composition,
          x.graph,
          x.placement,
          x.corridors,
          f.plan,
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
  assert.ok(counts.faction > 0);
  assert.equal(counts.encounter, counts.faction);
  t.diagnostic(JSON.stringify(counts));
});
