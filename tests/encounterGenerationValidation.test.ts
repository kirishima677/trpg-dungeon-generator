import { test } from "node:test";
import assert from "node:assert/strict";
import {
  encounterLineFixture,
  generationEntry,
  generationRole,
} from "./fixtures/encounterGenerationFixture";
import {
  generateEncountersAndEntities,
  validateEncounterEntityPlan,
  renderEncounterEntitySvg,
  renderEncounterRoomReport,
  exportEncounterEntityDebugJson,
} from "../src/model/generation/encounters";
import type { EncounterEntityPlan } from "../src/model/generation/encounters";
import { prepareEncounterModel } from "../src/model/generation/encounters/model";
import { EncounterRun } from "../src/model/generation/encounters/runtime";
import { prepareFactionModel } from "../src/model/generation/factions/model";
import { FactionRun } from "../src/model/generation/factions/runtime";
import { finalizeFactionPlan } from "../src/model/generation/factions/plan";
import { finalizeEncounterEntityPlan } from "../src/model/generation/encounters/plan";
import { entityDungeon } from "./fixtures/entityFixture";
import { buildScenarioPublishDocument } from "../src/publishing/publishDocumentBuilder";
import { defaultPublishProfile } from "../src/publishing/publishProfile";
import { defaultScenarioGuideOptions } from "../src/publishing/scenario/scenarioGuide";
import {
  resolveEncounter,
  resolveEncounterFacts,
  connectedRoomCount,
} from "../src/model/encounter/resolver";
import {
  encounterContextFixture,
  encounterTemplateFixture,
  encounterBindings,
} from "./fixtures/encounterFixture";
import { canonicalSerialize } from "../src/model/generation/canonical";
type X = Awaited<ReturnType<typeof encounterLineFixture>>;
async function plan(x: X) {
  const r = await generateEncountersAndEntities(
    x.context,
    x.composition,
    x.graph,
    x.placement,
    x.corridors,
    x.factions,
  );
  assert.equal(r.status, "success", JSON.stringify(r));
  if (r.status !== "success") throw Error();
  return r.plan;
}
const check = (x: X, p: unknown) =>
  validateEncounterEntityPlan(
    x.context,
    x.composition,
    x.graph,
    x.placement,
    x.corridors,
    x.factions,
    p,
  );
test("shared facts Resolver preserves all manual candidates, warnings, applicability, degree and role/entry results", () => {
  const ctx = encounterContextFixture(),
    t = encounterTemplateFixture(),
    bindings = encounterBindings(ctx),
    d = ctx.dungeon,
    room = d.rooms.find((r) => r.id === ctx.roomId),
    a = resolveEncounter(t, ctx, bindings),
    b = resolveEncounterFacts(
      t,
      {
        room,
        dungeonTheme: d.theme?.themeSnapshot,
        factions: d.factions,
        roomControl: d.roomFactionAssignments.find(
          (c) => c.roomId === room?.id,
        ),
        factionRelations: d.factionRelations,
        connectedRoomCount: connectedRoomCount(ctx),
        contents: ctx.contents,
      },
      bindings,
    );
  assert.deepEqual(a, b);
});
test("independent validator rejects primary and derived Plan corruptions without RNG or input mutation", async () => {
  const x = await encounterLineFixture(3, (i) => {
      i.encounters[0].factionRoles = [generationRole("owner")];
      i.encounters[0].entries[0].factionRoleId = "owner";
      i.encounters[0].entries.push(generationEntry("extra", "event", false));
    }),
    p = await plan(x),
    before = canonicalSerialize(p),
    mutations: ((p: EncounterEntityPlan) => void)[] = [
      (q) => (q.factionIdentity = "bad"),
      (q) => (q.corridorIdentity = "bad"),
      (q) => (q.placementIdentity = "bad"),
      (q) => (q.graphIdentity = "bad"),
      (q) => (q.compositionIdentity = "bad"),
      (q) => (q.inputFingerprint.value = "bad"),
      (q) => (q.execution.seed = "bad"),
      (q) => (q.execution.encounterAttemptIndex = -1),
      (q) => (q.schemaVersion = "bad" as never),
      (q) => (q.encounterGenerationVersion = "bad" as never),
      (q) => q.entities.pop(),
      (q) => q.entities.push(q.entities[0]),
      (q) => (q.entities[0].roomKey = "missing"),
      (q) => (q.entities[0].contentDefinitionId = "missing"),
      (q) => (q.entities[0].kind = "treasure"),
      (q) => (q.entities[0].quantity = 0),
      (q) => (q.entities[0].quantity = 0.5),
      (q) => (q.entities[0].quantity = 1000001),
      (q) => (q.entities[0].factionKey = "missing"),
      (q) => (q.entities[0].factionKey = null),
      (q) => (q.entities[0].visibility = "public"),
      (q) => (q.entities[0].gmNotes = "edited"),
      (q) =>
        ((q.entities[0].origin as Record<string, unknown>).encounterKey =
          "missing"),
      (q) =>
        ((q.entities[0].origin as Record<string, unknown>).encounterEntryId =
          "missing"),
      (q) =>
        ((q.entities[0].origin as Record<string, unknown>).roleId = "missing"),
      (q) =>
        ((q.entities[0] as unknown as Record<string, unknown>).extra = true),
      (q) => q.encounters.pop(),
      (q) => q.encounters.push(q.encounters[0]),
      (q) => (q.encounters[0].entityKeys = []),
      (q) => q.encounters[0].entityKeys.push("missing"),
      (q) => (q.encounters[0].roleBindings = []),
      (q) => q.encounters[0].roleBindings.push(q.encounters[0].roleBindings[0]),
      (q) => (q.encounters[0].origin.slotIndex = 100),
      (q) => (q.encounters[0].publicDescription = "invented"),
      (q) => q.statistics.totalQuantity++,
      (q) => q.statistics.totalEntityGroupCount++,
      (q) => q.roomSummaries[0].entityGroupCount++,
      (q) => (q.encounterDecisions[0].requested = 0),
      (q) => q.encounterDecisions.pop(),
      (q) => q.optionalDecisions.pop(),
      (q) =>
        q.skippedEntries.push({
          encounterKey: q.encounters[0].key,
          entryId: "guard",
          reason: "capacity",
        }),
    ];
  for (const mutate of mutations) {
    const q = structuredClone(p);
    mutate(q);
    assert.equal((await check(x, q)).valid, false, mutate.toString());
  }
  const v = await check(x, p);
  assert.equal(v.valid, true);
  assert.equal(v.metrics.randomWords, 0);
  assert.equal(canonicalSerialize(p), before);
});
test("explicit hostile/friendly/unknown Faction relations and contested Role assignments use the valid upstream Territory Plan unchanged", async () => {
  for (const relation of ["hostile", "friendly", "unknown"] as const) {
    const x = await encounterLineFixture(4, (i) => {
        i.profileSnapshot.factions.allowContestedRooms = true;
        const t = i.encounters[0];
        t.factionRoles = [
          generationRole("a", "room-contender"),
          generationRole("b", "room-contender"),
        ];
        t.factionRelations = [
          { roleAId: "a", roleBId: "b", allowedRelations: [relation] },
        ];
        t.entries = [
          { ...generationEntry("a"), factionRoleId: "a" },
          { ...generationEntry("b", "npc"), factionRoleId: "b" },
        ];
      }),
      fr = new FactionRun(x.context),
      fm = await prepareFactionModel(
        x.context,
        x.composition,
        x.graph,
        x.placement,
        x.corridors,
        fr,
      ),
      fs = x.factions.factions,
      seed = new Set(fs.flatMap((f) => f.territorySeedRoomKeys)),
      room = x.factions.roomControls.find((c) => !seed.has(c.roomKey))!.roomKey;
    const fp = finalizeFactionPlan(
        fm,
        fs,
        [
          {
            sourceFactionKey: fs[0].key,
            targetFactionKey: fs[1].key,
            relation,
          },
        ],
        x.factions.roomControls.map((c) =>
          c.roomKey === room
            ? {
                roomKey: room,
                status: "contested" as const,
                contenderFactionKeys: fs.map((f) => f.key),
              }
            : c,
        ),
        0,
        fr,
      ),
      r = await generateEncountersAndEntities(
        x.context,
        x.composition,
        x.graph,
        x.placement,
        x.corridors,
        fp,
      );
    assert.equal(r.status, "success", JSON.stringify(r));
    if (r.status !== "success") throw Error();
    assert.equal(r.plan.encounters.length, 1);
    assert.equal(r.plan.entities.length, 2);
    assert.equal(new Set(r.plan.entities.map((e) => e.factionKey)).size, 2);
    assert.equal(
      r.plan.statistics.factionStatistics.reduce((n, f) => n + f.contested, 0),
      2,
    );
  }
});
test("optional-role membership, same-Definition origins and randomized entry quantities remain locally isolated from unrelated definition switches", async () => {
  const a = await encounterLineFixture(4, (i) => {
      i.encounters[0].entries[0].quantity = { min: 1, max: 1000 };
    }),
    b = await encounterLineFixture(4, (i) => {
      i.encounters[0].entries[0].quantity = { min: 1, max: 1000 };
      i.encounters[0].entries.push(
        generationEntry("new-optional", "event", false),
      );
    }),
    pa = await plan(a),
    pb = await plan(b);
  const quantities = (p: EncounterEntityPlan) =>
    p.entities
      .filter((e) => e.kind === "monster")
      .map((e) => [e.roomKey, e.quantity])
      .sort((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1));
  assert.deepEqual(quantities(pa), quantities(pb));
  const make = (disable: boolean) =>
    encounterLineFixture(4, (i) => {
      i.profileSnapshot.encounters.enabled = false;
      i.profileSnapshot.contents.generateOptionalContents = true;
      for (const k of ["monster", "npc"] as const) {
        i.profileSnapshot.contents.optionalContentsByKind[k].chancePerRoom =
          0.5;
        i.profileSnapshot.contents.optionalContentsByKind[k].quantityPerGroup =
          { min: 1, max: 1000 };
      }
      if (disable)
        i.profileSnapshot.contents.optionalContentsByKind.npc.enabled = false;
    });
  const c = await make(false),
    d = await make(true);
  assert.deepEqual(quantities(await plan(c)), quantities(await plan(d)));
});
test("actual generated Entity metadata passes the existing Player whitelist without exposing keys, origin, membership or hidden snapshots", async () => {
  const x = await encounterLineFixture(1, (i) => {
      const e = i.encounters[0].entries[0];
      e.visibility = "public";
      e.publicDescription = "公開された足音";
      e.gmNotes = "GENERATION_PRIVATE_ENTRY";
      i.contents.find((c) => c.id === "content-monster")!.attributes.secret =
        "GENERATION_PRIVATE_ATTRIBUTE";
      i.encounters[0].gmNotes = "GENERATION_PRIVATE_TEMPLATE";
    }),
    p = await plan(x),
    d = entityDungeon();
  d.connections = [];
  d.rooms = d.rooms.slice(0, 1);
  d.factions = [];
  d.factionRelations = [];
  d.roomFactionAssignments = [];
  d.encounters = [];
  // Test-only projection bridge; production Document application remains out of scope.
  d.entities = p.entities.map((e) => ({
    id: e.key,
    roomId: d.rooms[0].id,
    sourceContentId: e.contentDefinitionId,
    contentSnapshot: x.context.catalogs.contents.get(e.contentDefinitionId)!,
    quantity: e.quantity,
    customName: e.customName,
    publicDescription: e.publicDescription,
    gmNotes: e.gmNotes,
    visibility: e.visibility,
  }));
  d.encounters = p.encounters.map((e) => {
    const t = x.context.catalogs.encounters.get(e.encounterTemplateId)!;
    return {
      id: e.key,
      roomId: d.rooms[0].id,
      sourceEncounterId: t.id,
      encounterSnapshot: t,
      factionBindings: [],
      customName: "",
      situation: t.situation,
      objectives: t.objectives,
      gmNotes: "GENERATION_PRIVATE_INSTANCE",
      visibility: e.visibility,
      publicDescription: e.publicDescription,
      acceptedWarnings: [],
    };
  });
  const projected = buildScenarioPublishDocument(
      d,
      defaultPublishProfile("player"),
      { ...defaultScenarioGuideOptions("player"), includeMap: false },
    ),
    text = JSON.stringify(projected);
  assert.match(text, /公開された足音/);
  assert.doesNotMatch(
    text,
    /GENERATION_PRIVATE|entity-0001|factionKey|origin|attributes|contentDefinitionId|roleBindings/,
  );
  const svg = renderEncounterEntitySvg(
    x.context,
    x.placement,
    x.corridors,
    x.factions,
    p,
  );
  assert.match(svg, /E1\/G1/);
  assert.match(renderEncounterRoomReport(x.context, p), /GM only/);
  assert.equal(JSON.parse(exportEncounterEntityDebugJson(p)).audience, "gm");
});
test("public Validator independently rebuilds derived data from alternate legal quantities rather than reproducing RNG", async () => {
  const x = await encounterLineFixture(2),
    p = await plan(x),
    run = new EncounterRun(x.context),
    model = await prepareEncounterModel(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
      x.factions,
      run,
    ),
    entities = structuredClone(p.entities);
  entities[0].quantity = entities[0].quantity === 2 ? 3 : 2;
  const q = finalizeEncounterEntityPlan(
    model,
    p.encounters,
    entities,
    p.encounterDecisions,
    p.optionalDecisions,
    p.skippedEntries,
    0,
    run,
  );
  assert.equal((await check(x, q)).valid, true);
});
test("all Entry selection modes, tag/exclude rules and Theme intersection reuse the manual policy semantics without full-library fallback", async () => {
  for (const mode of ["all", "filtered", "explicit", "none"] as const) {
    const x = await encounterLineFixture(1, (i) => {
        const c = i.contents.find((c) => c.id === "content-monster")!;
        c.tags = ["guard"];
        const entry = i.encounters[0].entries[0];
        entry.source = {
          mode: "selection",
          selection: {
            mode,
            includeContentIds: mode === "explicit" ? [c.id] : [],
            excludeContentIds: [],
            tags: {
              allOf: mode === "filtered" ? ["guard"] : [],
              anyOf: [],
              noneOf: [],
            },
          },
        };
      }),
      p = await plan(x);
    assert.equal(p.encounters.length, mode === "none" ? 0 : 1);
  }
  const excluded = await encounterLineFixture(
    2,
    (i) =>
      (i.dungeonThemeSnapshot!.contentSelection.monster.excludeContentIds = [
        "content-monster",
      ]),
  );
  assert.equal((await plan(excluded)).entities.length, 0);
});
test("primary Faction Encounter selection is a real constraint and never bypassed by successful Role matching", async () => {
  const x = await encounterLineFixture(3, (i) => {
      const t = i.encounters[0];
      t.factionRoles = [generationRole("owner")];
      t.primaryFactionRoleId = "owner";
      t.entries[0].factionRoleId = "owner";
      for (const f of i.factions) f.encounterSelection.mode = "none";
    }),
    p = await plan(x);
  assert.equal(p.encounters.length, 0);
  assert.equal(p.entities.length, 0);
});
test("normal physical merge shortcuts are not substituted for the existing successful logical neighbor condition", async () => {
  const { greedyRoutingFixture } = await import(
    "./fixtures/fixedRoutingFixture"
  );
  const { enableFactionInput } = await import(
    "./fixtures/factionGenerationFixture"
  );
  const { enableEncounterInput } = await import(
    "./fixtures/encounterGenerationFixture"
  );
  const { generateCorridors } = await import(
    "../src/model/generation/corridors"
  );
  const { generateFactionTerritories } = await import(
    "../src/model/generation/factions"
  );
  const x = await greedyRoutingFixture(
      true,
      "encounter-logical-degree",
      undefined,
      (i) => {
        enableFactionInput(i, 2);
        enableEncounterInput(i);
        i.encounters[0].applicability.minConnectedRooms = 3;
      },
    ),
    r = await generateCorridors(x.context, x.composition, x.graph, x.placement);
  assert.equal(r.status, "success");
  if (r.status !== "success") throw Error();
  assert.ok(r.plan.statistics.additionalPhysicalAdjacencyCount > 0);
  const f = await generateFactionTerritories(
    x.context,
    x.composition,
    x.graph,
    x.placement,
    r.plan,
  );
  assert.equal(f.status, "success");
  if (f.status !== "success") throw Error();
  const e = await generateEncountersAndEntities(
    x.context,
    x.composition,
    x.graph,
    x.placement,
    r.plan,
    f.plan,
  );
  assert.equal(e.status, "success");
  if (e.status !== "success") throw Error();
  assert.equal(e.plan.encounters.length, 0);
});
test("opaque Theme/Entry IDs cannot collide with optional Definition duplicate keys across different origins", async () => {
  const { compositionFixture } = await import("./fixtures/compositionFixture");
  const { factionPipeline, enableFactionInput } = await import(
    "./fixtures/factionGenerationFixture"
  );
  const { enableEncounterInput } = await import(
    "./fixtures/encounterGenerationFixture"
  );
  const { generateFactionTerritories } = await import(
    "../src/model/generation/factions"
  );
  const input = compositionFixture();
  input.roomThemes = [
    {
      ...input.roomThemes[0],
      id: "monster",
      requiredContents: [
        {
          id: "content-monster",
          contentId: "content-monster",
          expectedKind: "monster",
          quantity: 1,
          customName: "",
          publicDescription: "",
          gmNotes: "",
          visibility: "gm-only",
        },
      ],
    },
  ];
  input.profileSnapshot.scale.roomCount = { min: 1, max: 1 };
  enableFactionInput(input, 1);
  enableEncounterInput(input);
  input.profileSnapshot.encounters.enabled = false;
  input.profileSnapshot.contents.generateOptionalContents = true;
  for (const [kind, rule] of Object.entries(
    input.profileSnapshot.contents.optionalContentsByKind,
  )) {
    rule.enabled = kind === "monster";
    rule.chancePerRoom = 1;
  }
  const x = await factionPipeline(input, "opaque-origin-ids");
  assert.equal(x.stage, "complete");
  if (x.stage !== "complete") throw Error();
  const f = await generateFactionTerritories(
    x.context,
    x.composition,
    x.graph,
    x.placement,
    x.corridors,
  );
  assert.equal(f.status, "success");
  if (f.status !== "success") throw Error();
  const r = await generateEncountersAndEntities(
    x.context,
    x.composition,
    x.graph,
    x.placement,
    x.corridors,
    f.plan,
  );
  assert.equal(r.status, "success", JSON.stringify(r));
  if (r.status !== "success") throw Error();
  assert.equal(r.plan.entities.length, 2);
  assert.equal(r.plan.statistics.requiredEntityGroupCount, 1);
  assert.equal(r.plan.statistics.optionalEntityGroupCount, 1);
});
