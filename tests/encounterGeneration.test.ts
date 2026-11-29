import { test } from "node:test";
import assert from "node:assert/strict";
import {
  encounterLineFixture,
  generationEncounter,
  generationEntry,
  generationRole,
  generationContent,
} from "./fixtures/encounterGenerationFixture";
import {
  generateEncountersAndEntities,
  validateEncounterEntityPlan,
} from "../src/model/generation/encounters";
import type {
  EncounterEntityPlan,
  EncounterEntityGenerationOptions,
} from "../src/model/generation/encounters";
import { canonicalSerialize } from "../src/model/generation/canonical";
import { CONTENT_KINDS } from "../src/model/content";
import { createGenerationWorkBudget } from "../src/model/generation/workBudget";
import { buildGenerationContext } from "../src/model/generation/context";
import {
  buildRecipeExport,
  parseRecipeJson,
} from "../src/model/generation/recipe";
type Fixture = Awaited<ReturnType<typeof encounterLineFixture>>;
const run = (x: Fixture, options: EncounterEntityGenerationOptions = {}) =>
  generateEncountersAndEntities(
    x.context,
    x.composition,
    x.graph,
    x.placement,
    x.corridors,
    x.factions,
    options,
  );
const validate = (x: Fixture, p: unknown) =>
  validateEncounterEntityPlan(
    x.context,
    x.composition,
    x.graph,
    x.placement,
    x.corridors,
    x.factions,
    p,
  );
function success(r: Awaited<ReturnType<typeof run>>): EncounterEntityPlan {
  assert.equal(r.status, "success", JSON.stringify(r));
  if (r.status !== "success") throw Error();
  return r.plan;
}
function required(i: Parameters<typeof generationContent>[0] = "object") {
  return {
    id: "required",
    contentId: `content-${i}`,
    expectedKind: i,
    quantity: 10,
    customName: "必須",
    publicDescription: "公開説明",
    gmNotes: "秘密",
    visibility: "gm-only" as const,
  };
}
test("disabled Encounter and optional stages retain every required entry, including zero-weight Content and distinct same-Definition origins", async () => {
  const x = await encounterLineFixture(3, (i) => {
      i.profileSnapshot.encounters.enabled = false;
      i.profileSnapshot.contents.generateOptionalContents = false;
      i.profileSnapshot.contents.contentWeights = [
        { definitionId: "content-object", weight: 0 },
      ];
      for (const t of i.roomThemes)
        t.requiredContents = [required(), { ...required(), id: "required-2" }];
    }),
    p = success(await run(x));
  assert.equal(p.encounters.length, 0);
  assert.equal(p.entities.length, 6);
  assert.equal(p.statistics.totalQuantity, 60);
  assert.ok(
    p.entities.every((e) => e.factionKey === null && e.quantity === 10),
  );
  assert.equal(
    new Set(p.entities.map((e) => canonicalSerialize([e.roomKey, e.origin])))
      .size,
    6,
  );
  assert.equal((await validate(x, p)).valid, true);
});
test("single room / no Factions generates a Faction-free Encounter without UUIDs or implicit membership", async () => {
  const x = await encounterLineFixture(
      1,
      (i) => (i.profileSnapshot.factions.enabled = false),
    ),
    p = success(await run(x));
  assert.equal(p.encounters.length, 1);
  assert.equal(p.entities.length, 1);
  assert.equal(p.entities[0].factionKey, null);
  assert.match(p.entities[0].key, /^entity-0001$/);
  assert.equal((await validate(x, p)).valid, true);
});
test("required controller Role binds the actual owner while an any-faction NPC can belong to a different territory owner", async () => {
  const x = await encounterLineFixture(4, (i) => {
      const t = i.encounters[0];
      t.factionRoles = [
        generationRole("owner"),
        generationRole("visitor", "any-faction"),
      ];
      t.entries = [
        { ...generationEntry("guard"), factionRoleId: "owner" },
        { ...generationEntry("visitor", "npc"), factionRoleId: "visitor" },
      ];
    }),
    before = canonicalSerialize([
      x.context.recipe,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
      x.factions,
    ]),
    p = success(await run(x));
  assert.equal(p.encounters.length, 4);
  assert.equal(p.entities.length, 8);
  assert.ok(
    p.statistics.factionStatistics.reduce((n, f) => n + f.otherTerritory, 0) >
      0,
  );
  for (const e of p.encounters) {
    const control = x.factions.roomControls.find(
      (c) => c.roomKey === e.roomKey,
    )!;
    assert.equal(control.status, "controlled");
    if (control.status === "controlled")
      assert.equal(
        e.roleBindings.find((b) => b.roleId === "owner")!.factionKey,
        control.controllerFactionKey,
      );
    assert.equal(new Set(e.roleBindings.map((b) => b.factionKey)).size, 2);
  }
  assert.equal(
    canonicalSerialize([
      x.context.recipe,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
      x.factions,
    ]),
    before,
  );
  assert.ok(Object.isFrozen(p.entities[0]));
});
test("missing and zero-weight Encounter candidates are normal skips, not a whole-dungeon impossibility", async () => {
  for (const mode of ["empty", "zero", "inapplicable"] as const) {
    const x = await encounterLineFixture(3, (i) => {
        if (mode === "empty") i.encounters = [];
        if (mode === "zero")
          i.profileSnapshot.encounters.defaultEncounterWeight = 0;
        if (mode === "inapplicable")
          i.encounters[0].applicability.minRoomCells = 2;
      }),
      p = success(await run(x));
    assert.equal(p.encounters.length, 0);
    assert.equal(p.statistics.chanceSelectedRoomCount, 3);
    assert.equal(p.statistics.skippedEncounterCount, 3);
    assert.ok(p.encounterDecisions.every((d) => d.status === "no-template"));
  }
});
test("probability zero/one and fixed quantities consume no unnecessary local RNG words in a forced single-room case", async () => {
  for (const prob of [0, 1]) {
    const x = await encounterLineFixture(1, (i) => {
        i.profileSnapshot.encounters.roomEncounterChance = prob;
        i.encounters[0].entries[0].quantity = { min: 7, max: 7 };
      }),
      r = await run(x),
      p = success(r);
    assert.equal(p.encounters.length, prob);
    assert.equal(r.metrics.randomWords, 0);
    if (prob) assert.equal(p.entities[0].quantity, 7);
  }
});
test("Template duplicates are per room, different rooms may repeat, and wishes stay distinct from achieved counts", async () => {
  for (const repeat of [true, false]) {
    const x = await encounterLineFixture(3, (i) => {
        i.profileSnapshot.encounters.encountersPerSelectedRoom = {
          min: 2,
          max: 2,
        };
        i.profileSnapshot.encounters.allowRepeatedTemplates = repeat;
      }),
      p = success(await run(x));
    assert.equal(p.encounters.length, repeat ? 6 : 3);
    assert.equal(p.statistics.requestedEncounterCount, 6);
    assert.equal(p.statistics.skippedEncounterCount, repeat ? 0 : 3);
    assert.equal((await validate(x, p)).valid, true);
  }
});
test("global Encounter limit allocates rounds across shuffled rooms and never always favors the first room", async () => {
  const rooms = new Set<string>();
  for (let seed = 0; seed < 8; seed++) {
    const x = await encounterLineFixture(
        4,
        (i) => (i.profileSnapshot.encounters.maxTotalEncounters = 1),
        `allocation-${seed}`,
      ),
      p = success(await run(x));
    assert.equal(p.encounters.length, 1);
    rooms.add(p.encounters[0].roomKey);
    assert.equal(p.statistics.skippedEncounterCount, 3);
  }
  assert.ok(rooms.size > 1);
});
test("joint Role search rejects locally valid but globally conflicting distinct domains and leaves no orphan Encounter entities", async () => {
  const x = await encounterLineFixture(3, (i) => {
      const t = i.encounters[0];
      t.factionRoles = [generationRole("a"), generationRole("b")];
      t.entries = [
        { ...generationEntry("a"), factionRoleId: "a" },
        { ...generationEntry("b", "npc"), factionRoleId: "b" },
      ];
    }),
    p = success(await run(x));
  assert.equal(p.encounters.length, 0);
  assert.equal(p.entities.length, 0);
  assert.equal((await validate(x, p)).valid, true);
});
test("Role backtracking jointly considers member Content feasibility and chooses another Faction without altering territory", async () => {
  const x = await encounterLineFixture(3, (i) => {
      const t = i.encounters[0];
      t.factionRoles = [generationRole("side", "any-faction")];
      t.entries = [{ ...generationEntry(), factionRoleId: "side" }];
      i.factions[0].memberSelection.monster.mode = "none";
    }),
    p = success(await run(x));
  assert.equal(p.encounters.length, 3);
  for (const e of p.entities) {
    assert.ok(e.factionKey);
    assert.equal(
      x.factions.factions.find((f) => f.key === e.factionKey)!
        .factionDefinitionId,
      "faction-def-1",
    );
  }
});
test("unknown diplomacy does not satisfy neutral/hostile Relation conditions, but explicitly unknown conditions succeed", async () => {
  for (const relation of ["hostile", "neutral", "unknown"] as const) {
    const x = await encounterLineFixture(3, (i) => {
        const t = i.encounters[0];
        t.factionRoles = [
          generationRole("a", "any-faction"),
          generationRole("b", "any-faction"),
        ];
        t.factionRelations = [
          { roleAId: "a", roleBId: "b", allowedRelations: [relation] },
        ];
      }),
      p = success(await run(x));
    assert.equal(p.encounters.length, relation === "unknown" ? 3 : 0);
  }
});
test("optional unbound Role skips only its own optional Entry; fixed Encounter optional entries have no invented chance", async () => {
  const x = await encounterLineFixture(1, (i) => {
      i.profileSnapshot.factions.enabled = false;
      const t = i.encounters[0];
      t.factionRoles = [generationRole("visitor", "any-faction", false)];
      t.entries.push(
        {
          ...generationEntry("visitor", "npc", false),
          factionRoleId: "visitor",
        },
        generationEntry("alarm", "event", false),
      );
    }),
    p = success(await run(x));
  assert.equal(p.encounters.length, 1);
  assert.equal(p.entities.length, 2);
  assert.equal(p.skippedEntries.length, 1);
  assert.equal(p.skippedEntries[0].reason, "unbound-role");
  assert.ok(p.entities.some((e) => e.kind === "event"));
});
test("required Content capacity precedes all Encounter required blocks, which precede optional Encounter entries and independent content", async () => {
  const x = await encounterLineFixture(3, (i) => {
      for (const t of i.roomThemes) t.requiredContents = [required()];
      i.profileSnapshot.limits.maxTotalEntities = 6;
      i.encounters[0].entries.push(generationEntry("extra", "npc", false));
      i.profileSnapshot.contents.generateOptionalContents = true;
      for (const k of CONTENT_KINDS)
        i.profileSnapshot.contents.optionalContentsByKind[k].chancePerRoom = 1;
    }),
    p = success(await run(x));
  assert.equal(p.entities.length, 6);
  assert.equal(p.statistics.requiredEntityGroupCount, 3);
  assert.equal(p.statistics.encounterEntityGroupCount, 3);
  assert.equal(p.statistics.optionalEntityGroupCount, 0);
  assert.equal(p.skippedEntries.length, 3);
  assert.ok(
    p.entities
      .filter((e) => e.origin.kind === "room-theme-required")
      .every((e) => e.quantity === 10),
  );
  assert.equal((await validate(x, p)).valid, true);
});
test("a failed expensive Template is replaced by a smaller Template, with stable keys and no draft leaks", async () => {
  const x = await encounterLineFixture(1, (i) => {
      i.profileSnapshot.limits.maxTotalEntities = 1;
      const t = generationEncounter("large");
      t.entries = [generationEntry("one"), generationEntry("two")];
      i.encounters = [t, generationEncounter("small")];
      i.profileSnapshot.encounters.encounterWeights = [
        { definitionId: "large", weight: 1000000 },
      ];
    }),
    p = success(await run(x));
  assert.equal(p.encounters.length, 1);
  assert.equal(p.encounters[0].encounterTemplateId, "small");
  assert.equal(p.entities.length, 1);
  assert.equal(p.encounters[0].key, "encounter-0001");
  assert.equal(p.entities[0].key, "entity-0001");
});
test("all six existing Content kinds support independent optional generation, bounded quantity, local duplicate scope and no automatic affiliation", async () => {
  const x = await encounterLineFixture(2, (i) => {
      i.profileSnapshot.encounters.enabled = false;
      i.profileSnapshot.contents.generateOptionalContents = true;
      for (const kind of CONTENT_KINDS) {
        Object.assign(i.profileSnapshot.contents.optionalContentsByKind[kind], {
          chancePerRoom: 1,
          groupsPerSelectedRoom: { min: 2, max: 2 },
          quantityPerGroup: { min: 3, max: 5 },
          allowRepeatedDefinitions: false,
        });
      }
      i.profileSnapshot.contents.contentWeights = [
        { definitionId: "content-altar", weight: 0 },
      ];
    }),
    p = success(await run(x));
  assert.equal(p.entities.length, 12);
  assert.equal(p.statistics.optionalEntityGroupCount, 12);
  assert.ok(
    p.entities.every(
      (e) => e.quantity >= 3 && e.quantity <= 5 && e.factionKey === null,
    ),
  );
  for (const kind of CONTENT_KINDS)
    assert.equal(p.entities.filter((e) => e.kind === kind).length, 2);
  assert.equal((await validate(x, p)).valid, true);
});
test("selection-mode Entry ignores weight-zero choices but fixed required Entries ignore arbitrary selection weights", async () => {
  const x = await encounterLineFixture(1, (i) => {
      i.contents.push(generationContent("monster", "excluded"));
      i.profileSnapshot.contents.contentWeights = [
        { definitionId: "excluded", weight: 0 },
        { definitionId: "content-monster", weight: 0 },
      ];
      i.encounters[0].entries[0].source = {
        mode: "fixed",
        contentId: "content-monster",
      };
    }),
    p = success(await run(x));
  assert.equal(p.entities[0].contentDefinitionId, "content-monster");
  const y = await encounterLineFixture(1, (i) => {
    i.profileSnapshot.contents.contentWeights = [
      { definitionId: "content-monster", weight: 0 },
    ];
    i.encounters[0].entries[0].source = {
      mode: "selection",
      selection: {
        mode: "all",
        includeContentIds: [],
        excludeContentIds: [],
        tags: { allOf: [], anyOf: [], noneOf: [] },
      },
    };
  });
  assert.equal(success(await run(y)).entities.length, 0);
});
test("all origins retain independent groups even for the same Definition and never merge quantities", async () => {
  const x = await encounterLineFixture(1, (i) => {
      i.roomThemes[0].requiredContents = [required("monster")];
      i.encounters[0].entries[0].quantity = { min: 1, max: 1 };
      i.profileSnapshot.contents.generateOptionalContents = true;
      for (const kind of CONTENT_KINDS)
        i.profileSnapshot.contents.optionalContentsByKind[kind].enabled =
          kind === "monster";
      i.profileSnapshot.contents.optionalContentsByKind.monster.chancePerRoom = 1;
    }),
    p = success(await run(x));
  assert.equal(p.entities.length, 3);
  assert.equal(new Set(p.entities.map((e) => e.origin.kind)).size, 3);
  assert.equal(new Set(p.entities.map((e) => e.contentDefinitionId)).size, 1);
});
test("shared budgets, attempt/backtrack caps, cancellation and invalid upstream data never return partial success", async () => {
  const x = await encounterLineFixture(3),
    budget = createGenerationWorkBudget(120);
  budget.consume(20);
  const b = await run(x, { budget });
  assert.equal(b.status, "budget-exceeded");
  assert.equal(budget.used, 20 + b.metrics.workUnits);
  assert.equal(
    (await run(x, { signal: { aborted: true } })).status,
    "cancelled",
  );
  assert.equal((await run(x, { attemptIndex: -1 })).status, "invalid-input");
  const invalid = structuredClone(x.factions);
  invalid.statistics.factionCount++;
  const r = await generateEncountersAndEntities(
    x.context,
    x.composition,
    x.graph,
    x.placement,
    x.corridors,
    invalid,
  );
  assert.equal(r.status, "invalid-input");
  assert.equal(r.metrics.randomWords, 0);
  assert.ok(!("plan" in b));
  const limited = await encounterLineFixture(
    3,
    (i) => (i.profileSnapshot.limits.maxEncounterAttempts = 1),
  );
  assert.equal((await run(limited)).status, "budget-exceeded");
});
test("Recipe export/import and unrelated RNG use preserve all decisions at the largest safe attempt index", async () => {
  const x = await encounterLineFixture(4),
    p = success(await run(x, { attemptIndex: Number.MAX_SAFE_INTEGER })),
    rng = await x.context.randomStreams.create(["scenario", "unrelated"]);
  for (let n = 0; n < 50; n++) rng.nextUint32();
  const restored = await buildGenerationContext(
    await parseRecipeJson(
      JSON.stringify(await buildRecipeExport(x.context.recipe)),
    ),
  );
  assert.equal(restored.status, "ready");
  if (restored.status !== "ready") throw Error();
  const q = success(
    await generateEncountersAndEntities(
      restored.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
      x.factions,
      { attemptIndex: Number.MAX_SAFE_INTEGER },
    ),
  );
  assert.equal(canonicalSerialize(p), canonicalSerialize(q));
  assert.equal((await validate(x, p)).metrics.randomWords, 0);
});
test("per-room 50-Group limit is independent from quantity, and repeated optional Definitions retain separate slot origins", async () => {
  const x = await encounterLineFixture(1, (i) => {
      i.profileSnapshot.encounters.allowRepeatedTemplates = true;
      i.profileSnapshot.encounters.encountersPerSelectedRoom = {
        min: 20,
        max: 20,
      };
      i.encounters[0].entries = ["a", "b", "c"].map((id) => ({
        ...generationEntry(id),
        quantity: { min: 1000000, max: 1000000 },
      }));
      i.encounters[0].entries.push({
        ...generationEntry("optional", "event", false),
        quantity: { min: 1, max: 1 },
      });
    }),
    p = success(await run(x));
  assert.equal(p.encounters.length, 16);
  assert.equal(p.entities.length, 50);
  assert.equal(p.statistics.totalQuantity, 48000002);
  assert.equal((await validate(x, p)).valid, true);
  const y = await encounterLineFixture(1, (i) => {
      i.profileSnapshot.encounters.enabled = false;
      i.profileSnapshot.contents.generateOptionalContents = true;
      for (const [kind, rule] of Object.entries(
        i.profileSnapshot.contents.optionalContentsByKind,
      )) {
        rule.enabled = kind === "monster";
        rule.chancePerRoom = 1;
        rule.groupsPerSelectedRoom = { min: 3, max: 3 };
        rule.allowRepeatedDefinitions = true;
      }
    }),
    q = success(await run(y));
  assert.equal(q.entities.length, 3);
  assert.equal(new Set(q.entities.map((e) => e.contentDefinitionId)).size, 1);
  assert.equal(
    new Set(q.entities.map((e) => canonicalSerialize(e.origin))).size,
    3,
  );
});
test("joint-role backtrack limit and cancellation during nested validation stop the invocation even when Encounters are optional", async () => {
  const x = await encounterLineFixture(3, (i) => {
      i.profileSnapshot.limits.maxBacktrackSteps = 1;
      i.encounters[0].factionRoles = [
        generationRole("a", "any-faction"),
        generationRole("b", "any-faction"),
      ];
      i.encounters[0].factionRelations = [
        { roleAId: "a", roleBId: "b", allowedRelations: ["hostile"] },
      ];
    }),
    r = await run(x);
  assert.equal(r.status, "budget-exceeded");
  assert.ok(r.diagnostics.some((d) => d.code === "ENCOUNTER_BACKTRACK_LIMIT"));
  assert.ok(!("plan" in r));
  let reads = 0;
  const cancelled = await run(x, {
    signal: {
      get aborted() {
        return ++reads > 100;
      },
    },
  });
  assert.equal(cancelled.status, "cancelled");
  assert.ok(cancelled.metrics.workUnits > 0);
  for (const opts of [{ attemptIndex: 0.5 }, { budget: {} }, { signal: {} }])
    assert.equal((await run(x, opts as never)).status, "invalid-input");
});
test("aggregate Snapshot materialization size is guarded without treating optional-stage interruption as success", async () => {
  const x = await encounterLineFixture(1, (i) => {
      const c = i.contents.find((c) => c.id === "content-monster")!;
      c.description = "x".repeat(100000);
      c.gmNotes = "y".repeat(100000);
      i.profileSnapshot.encounters.allowRepeatedTemplates = true;
      i.profileSnapshot.encounters.encountersPerSelectedRoom = {
        min: 20,
        max: 20,
      };
      i.encounters[0].entries = ["a", "b", "c"].map((id) =>
        generationEntry(id),
      );
    }),
    r = await run(x);
  assert.equal(r.status, "budget-exceeded");
  assert.ok(
    r.diagnostics.some((d) => d.code === "ENTITY_SNAPSHOT_PAYLOAD_LIMIT"),
  );
  assert.ok(!("plan" in r));
});
test("Entry-specific candidate weight overflow is rejected before content RNG", async () => {
  const x = await encounterLineFixture(1, (i) => {
      i.contents.push(generationContent("monster", "second"));
      i.profileSnapshot.contents.optionalContentsByKind.monster.defaultWeight =
        2 ** 32;
      i.encounters[0].entries[0].source = {
        mode: "selection",
        selection: {
          mode: "all",
          includeContentIds: [],
          excludeContentIds: [],
          tags: { allOf: [], anyOf: [], noneOf: [] },
        },
      };
    }),
    r = await run(x);
  assert.equal(r.status, "invalid-input");
  assert.ok(
    r.diagnostics.some((d) => d.code === "ENCOUNTER_CONTENT_WEIGHT_INVALID"),
  );
  assert.equal(r.metrics.randomWords, 0);
});
test("an exactly infeasible room/Template pair is not repeatedly retried in later optional slots", async () => {
  const x = await encounterLineFixture(3, (i) => {
      i.profileSnapshot.factions.enabled = false;
      i.profileSnapshot.encounters.allowRepeatedTemplates = true;
      i.profileSnapshot.encounters.encountersPerSelectedRoom = {
        min: 3,
        max: 3,
      };
      i.encounters[0].factionRoles = [generationRole("owner")];
    }),
    r = await run(x),
    p = success(r);
  assert.equal(p.encounters.length, 0);
  assert.equal(p.statistics.requestedEncounterCount, 9);
  assert.equal(r.metrics.attempts, 3);
  assert.equal((await validate(x, p)).valid, true);
});
