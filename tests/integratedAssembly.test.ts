import { test } from "node:test";
import assert from "node:assert/strict";
import {
  integratedFixture,
  integratedTime,
} from "./fixtures/integratedGenerationFixture";
import { canonicalSerialize } from "../src/model/generation/canonical";
import { validateIntegratedDungeonPlan } from "../src/model/generation/integrated";
import {
  assembleDungeonDocument,
  compareDocumentWithPlan,
  assertGeneratedIdMapping,
} from "../src/application/generation/assembly";
import { createGenerationWorkBudget } from "../src/model/generation/workBudget";
import {
  buildExportEnvelope,
  parseDungeonJson,
} from "../src/utils/exportImport";
import { createConnectionSceneResolver } from "../src/editor/connectors/corridor/connectionScene";
import { normalizeFixedRoute } from "../src/model/connections";
import {
  buildRecipeExport,
  parseRecipeJson,
} from "../src/model/generation/recipe";
import { generateDungeonCandidate } from "../src/application/generation";
import type { IntegratedDungeonPlan } from "../src/model/generation/integrated";
import { generationContent } from "./fixtures/encounterGenerationFixture";
let shared: ReturnType<typeof integratedFixture> | undefined;
const castle = () => (shared ??= integratedFixture());
test("optional-generated Entity groups preserve their explicit generation rule and slot across schema 1.8 round-trip", async () => {
  const { context, candidate: c } = await integratedFixture(
    "empty",
    "optional",
    (input) => {
      input.contents = [generationContent("treasure")];
      input.profileSnapshot.contents.generateOptionalContents = true;
      for (const [kind, rule] of Object.entries(
        input.profileSnapshot.contents.optionalContentsByKind,
      )) {
        rule.enabled = kind === "treasure";
        rule.chancePerRoom = 1;
        rule.groupsPerSelectedRoom = { min: 1, max: 1 };
      }
    },
  );
  assert.equal(c.document.entities.length, 1);
  const entity = c.document.entities[0];
  assert.equal(entity.origin?.type, "optional-generated");
  if (entity.origin?.type === "optional-generated") {
    assert.equal(entity.origin.generationRuleKey, "treasure");
    assert.equal(entity.origin.slotIndex, 0);
  }
  const loaded = parseDungeonJson(
    JSON.stringify(buildExportEnvelope(c.document)),
  ).dungeon;
  assert.deepEqual(loaded.entities, c.document.entities);
  assert.ok(
    compareDocumentWithPlan(context, loaded, c.plan, c.idMapping).equal,
  );
});
test("castle, faction-free ruins and empty exploration assemble into schema 1.8 Documents with exact geometry and typed references after JSON round-trip", async () => {
  for (const sample of ["castle", "ruins", "empty"] as const) {
    const { context, candidate: c } =
      sample === "castle" ? await castle() : await integratedFixture(sample);
    assert.equal(c.document.version, "1.8.0");
    assert.equal(c.document.markdown, c.scenarioDocuments.gmMarkdown);
    assert.equal(c.document.rooms.length, c.plan.statistics.roomCount);
    assert.ok(
      compareDocumentWithPlan(context, c.document, c.plan, c.idMapping).equal,
    );
    const loaded = parseDungeonJson(
      JSON.stringify(buildExportEnvelope(c.document)),
    ).dungeon;
    assert.ok(
      compareDocumentWithPlan(context, loaded, c.plan, c.idMapping).equal,
    );
    const scene = createConnectionSceneResolver()(
      loaded.rooms,
      loaded.connections,
    );
    assert.equal(
      scene.network.cells.length,
      c.plan.plans.routing.network.cells.length,
    );
    assert.ok(scene.drawings.every((d) => d.result.status === "success"));
    assert.equal(c.report.stages.at(-1)!.stage, "document-validation");
    assert.equal(
      c.report.budget.used,
      c.report.budget.successfulAttempts +
        c.report.budget.failedAttempts +
        c.report.budget.control,
    );
    for (const e of loaded.entities) {
      assert.ok(loaded.rooms.some((r) => r.id === e.roomId));
      if (e.factionId)
        assert.ok(loaded.factions.some((f) => f.id === e.factionId));
      if (e.origin?.type === "encounter")
        assert.ok(
          loaded.encounters.some((x) => x.id === e.origin!.encounterInstanceId),
        );
    }
  }
});
test("independent integrated validation rejects mixed identities, attempts, geometry, facts, derived statistics and public data", async () => {
  const { context, candidate: c } = await castle();
  const mutations: ((p: IntegratedDungeonPlan) => void)[] = [
    (p) => (p.recipeIdentity = "x"),
    (p) => (p.generatorVersion = "bad" as never),
    (p) => (p.retryVersion = "bad" as never),
    (p) => (p.budgetVersion = "bad" as never),
    (p) => p.selectedAttempts.routing++,
    (p) => p.statistics.quantity++,
    (p) => (p.plans.routing.placementIdentity = "bad"),
    (p) => p.plans.placement.rooms[0].x++,
    (p) => p.plans.graph.edges.pop(),
    (p) => p.plans.faction.roomControls.pop(),
    (p) => (p.plans["encounter-entity"].entities[0].roomKey = "missing"),
    (p) =>
      (p.plans.scenario.objectives[0].targets = [
        { kind: "entity", entityKey: "missing" },
      ]),
    (p) => (p.plans.scenario.playerBriefing.title = "SECRET"),
  ];
  for (const mutate of mutations) {
    const p = structuredClone(c.plan);
    mutate(p);
    const v = await validateIntegratedDungeonPlan(context, p);
    assert.equal(v.valid, false, mutate.toString());
  }
  assert.equal(
    (await validateIntegratedDungeonPlan(context, c.plan)).valid,
    true,
  );
});
test("Document semantic comparison detects changed quantities, Snapshot, affiliations, origins, masks, routes and Markdown", async () => {
  const { context, candidate: c } = await castle();
  const mutations: ((d: typeof c.document) => void)[] = [
    (d) => d.entities[0].quantity++,
    (d) => (d.entities[0].contentSnapshot.name = "other"),
    (d) => (d.entities[0].visibility = "public"),
    (d) => (d.entities[0].factionId = "missing"),
    (d) => (d.encounters[0].factionBindings = []),
    (d) => (d.roomFactionAssignments[0].status = "unclaimed"),
    (d) => d.rooms[0].position.x++,
    (d) => delete d.connections[0].fixedRoute,
    (d) => (d.markdown += "changed"),
  ];
  for (const mutate of mutations) {
    const d = structuredClone(c.document);
    mutate(d);
    assert.equal(
      compareDocumentWithPlan(context, d, c.plan, c.idMapping).equal,
      false,
      mutate.toString(),
    );
  }
  const d = structuredClone(c.document),
    entity = d.entities.find((e) => e.origin?.type === "encounter")!;
  entity.origin = {
    type: "encounter",
    encounterInstanceId: "missing",
    entryId: "missing",
  };
  assert.equal(
    compareDocumentWithPlan(context, d, c.plan, c.idMapping).equal,
    false,
  );
});
test("ID allocation is globally unique, rejects missing/extra mappings and Definition reuse, and preserves meaning with different persistent IDs and Clock", async () => {
  const { context, candidate: c } = await castle();
  for (const factory of [
    () => "duplicate",
    () => context.recipe.sourceProfileId,
  ]) {
    const r = await assembleDungeonDocument(context, c.plan, {
      documentName: "x",
      idFactory: factory,
      clock: () => integratedTime,
    });
    assert.equal(r.status, "assembly-failed");
  }
  for (const mutate of [
    (m: typeof c.idMapping) => delete m.entities[Object.keys(m.entities)[0]],
    (m: typeof c.idMapping) => (m.rooms.extra = "unexpected"),
    (m: typeof c.idMapping) =>
      ((m as unknown as Record<string, unknown>).extra = {}),
  ]) {
    const m = structuredClone(c.idMapping);
    mutate(m);
    assert.throws(() => assertGeneratedIdMapping(context, c.plan, m));
  }
  let index = 0;
  const r = await assembleDungeonDocument(context, c.plan, {
    documentName: "renamed",
    idFactory: () => `alternate-${index++}`,
    clock: () => "2027-01-01T00:00:00.000Z",
  });
  assert.equal(r.status, "success", JSON.stringify(r));
  if (r.status !== "success") return;
  assert.notEqual(r.document.id, c.document.id);
  assert.equal(r.scenarioDocuments.gmMarkdown, c.scenarioDocuments.gmMarkdown);
  assert.ok(
    compareDocumentWithPlan(context, r.document, c.plan, r.idMapping).equal,
  );
  const mutable = structuredClone(r.document);
  mutable.rooms[0].piece.cells[0].x = 999;
  mutable.entities[0].contentSnapshot.name = "edited";
  assert.notEqual(
    context.catalogs.contents.get(mutable.entities[0].sourceContentId)!.name,
    "edited",
  );
  assert.equal(
    canonicalSerialize(context.recipe),
    canonicalSerialize(c.recipe),
  );
});
test("final integrated validation and assembly respect the same depleted budget and cancellation without skipping correctness checks", async () => {
  const { context, candidate: c } = await castle(),
    budget = createGenerationWorkBudget(10);
  const v = await validateIntegratedDungeonPlan(context, c.plan, { budget });
  assert.equal(v.valid, false);
  assert.equal(v.status, "budget-exceeded");
  assert.ok(budget.used <= 10);
  const b = createGenerationWorkBudget(1),
    a = await assembleDungeonDocument(context, c.plan, {
      documentName: "x",
      budget: b,
    });
  assert.equal(a.status, "budget-exceeded");
  assert.ok(b.used <= 1);
  const cancelled = await assembleDungeonDocument(context, c.plan, {
    documentName: "x",
    signal: { aborted: true },
  });
  assert.equal(cancelled.status, "cancelled");
  let reads = 0;
  const mid = await assembleDungeonDocument(context, c.plan, {
    documentName: "x",
    signal: {
      get aborted() {
        return ++reads > 10;
      },
    },
  });
  assert.equal(mid.status, "cancelled");
});
test("Recipe replay after deleting source libraries reproduces every Plan, attempt path, deterministic report and both Markdown documents", async () => {
  const { candidate: c, input } = await castle(),
    raw = JSON.stringify(await buildRecipeExport(c.recipe));
  input.pieces = [];
  input.roomThemes = [];
  input.contents = [];
  input.factions = [];
  input.encounters = [];
  const recipe = await parseRecipeJson(raw),
    r = await generateDungeonCandidate(recipe, {
      documentName: "replay",
      clock: () => "2028-01-01T00:00:00.000Z",
    });
  assert.equal(r.status, "success", JSON.stringify(r));
  if (r.status !== "success") return;
  assert.equal(
    canonicalSerialize(r.candidate.plan),
    canonicalSerialize(c.plan),
  );
  assert.deepEqual(r.candidate.report, c.report);
  assert.deepEqual(r.candidate.scenarioDocuments, c.scenarioDocuments);
  assert.notEqual(r.candidate.document.id, c.document.id);
});
test("fixed-route boundary rejects malformed/unknown/oversized geometry while old schema 1.0–1.7 documents remain importable", async () => {
  for (const value of [
    { version: "2", kind: "direct" },
    { version: "1", kind: "cells", cells: [] },
    {
      version: "1",
      kind: "cells",
      cells: [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ],
    },
    {
      version: "1",
      kind: "cells",
      cells: [
        { x: 0, y: 0 },
        { x: 0, y: 0 },
      ],
    },
    {
      version: "1",
      kind: "cells",
      cells: Array.from({ length: 4097 }, (_, x) => ({ x, y: 0 })),
    },
    { version: "1", kind: "direct", extra: "x" },
  ])
    assert.throws(() => normalizeFixedRoute(value));
  const { candidate: c } = await integratedFixture("empty");
  for (const version of [
    "1.0.0",
    "1.1.0",
    "1.2.0",
    "1.3.0",
    "1.4.0",
    "1.5.0",
    "1.6.0",
    "1.7.0",
  ]) {
    const e = buildExportEnvelope(c.document);
    e.schemaVersion = version;
    e.dungeon.version = version;
    const loaded = parseDungeonJson(JSON.stringify(e)).dungeon;
    assert.equal(loaded.version, "1.8.0");
    assert.equal(loaded.rooms[0].id, c.document.rooms[0].id);
  }
});
