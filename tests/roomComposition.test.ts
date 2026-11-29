import assert from "node:assert/strict";
import { test } from "node:test";
import {
  generateRoomComposition,
  validateRoomCompositionPlan,
} from "../src/model/generation/composition";
import {
  compositionContext,
  compositionPiece,
  prepareCompositionFixture,
  sampleCompositionFixture,
} from "./fixtures/compositionFixture";
import type { CompositionFixtureChange } from "./fixtures/compositionFixture";
import {
  createGenerationRecipe,
  buildRecipeExport,
  parseRecipeJson,
} from "../src/model/generation/recipe";
import { buildGenerationContext } from "../src/model/generation/context";
import { canonicalSerialize } from "../src/model/generation/canonical";
import { createGenerationWorkBudget } from "../src/model/generation/workBudget";
import type { RoomCompositionResult } from "../src/model/generation/composition";
const success = (r: RoomCompositionResult) => {
  assert.equal(r.status, "success", JSON.stringify(r));
  if (r.status !== "success") throw new Error(r.status);
  return r;
};
const required = (id: string, minCount: number, maxCount = 10, weight = 0) => ({
  id: `count-${id}`,
  roomThemeId: id,
  minCount,
  maxCount,
  weight,
});

test("count bounds tighten to the mandatory total and available maxima without drawing", async () => {
  const c = await compositionContext((p) => {
    p.scale.roomCount = { min: 1, max: 10 };
    p.roomComposition.defaultRoomThemeWeight = 0;
    p.roomComposition.roomThemeRules = [
      required("a", 2, 2),
      required("b", 3, 3),
    ];
  });
  const r = success(await generateRoomComposition(c));
  assert.equal(r.plan.roomCount, 5);
  assert.equal(r.metrics.roomCountRandomWords, 0);
  assert.equal(r.plan.statistics.requiredRoomCount, 5);
});
test("Piece weight is stored once regardless of its number of allowed rotations", async () => {
  const c = await compositionContext((p) => {
    p.placement.defaultPieceWeight = 3;
  });
  const r = success(await generateRoomComposition(c));
  assert.equal(r.plan.rooms[0].pieceCandidates[0].weight, 3);
  assert.equal(r.plan.rooms[0].pieceCandidates[0].variants.length, 4);
});
test("Piece map dimensions and individual weights cannot be relaxed for a mandatory room", async () => {
  const c = await compositionContext((p, s) => {
    p.scale.roomCount = { min: 1, max: 1 };
    p.scale.maxMapWidthCells = 2;
    p.scale.maxMapHeightCells = 3;
    p.placement.allowedRotations = [0];
    s.pieces = [
      compositionPiece("small", 1, 1, 1),
      compositionPiece("big", 3, 3, 4),
    ];
    p.placement.pieceWeights = [
      { definitionId: "small", weight: 1 },
      { definitionId: "big", weight: 1000 },
    ];
  });
  const r = success(await generateRoomComposition(c));
  assert.deepEqual(
    r.plan.rooms[0].pieceCandidates.map((p) => p.pieceId),
    ["small"],
  );
});
test("oversize required Content snapshots fail without allocating Entity Instances", async () => {
  const c = await compositionContext((p, s) => {
    p.roomComposition.roomThemeRules = [required("a", 1, 1)];
    s.contents[0].description = "祭".repeat(100000);
    s.roomThemes[0].requiredContents = [
      {
        id: "large",
        contentId: "content-altar",
        expectedKind: "object",
        quantity: 1,
        customName: "",
        publicDescription: "",
        gmNotes: "",
        visibility: "gm-only",
      },
    ];
  });
  const r = await generateRoomComposition(c);
  assert.equal(r.status, "proven-impossible");
  assert.ok(
    r.diagnostics.some(
      (d) => d.code === "COMPOSITION_REQUIRED_CONTENT_MISSING",
    ),
  );
});
test("sample pipeline builds independent intermediate Plan and restores the same Plan from Recipe", async () => {
  const recipe = await createGenerationRecipe(
      sampleCompositionFixture(),
      "sample",
    ),
    ready = await buildGenerationContext(recipe);
  assert.equal(ready.status, "ready");
  if (ready.status !== "ready") return;
  const before = canonicalSerialize(recipe),
    one = success(await generateRoomComposition(ready.context));
  assert.equal(canonicalSerialize(recipe), before);
  assert.equal(
    validateRoomCompositionPlan(ready.context, one.plan).valid,
    true,
  );
  assert.equal(
    one.plan.rooms.filter((r) => r.roomThemeId === "entrance").length,
    1,
  );
  assert.equal(
    one.plan.rooms.filter((r) => r.roomThemeId === "treasury").length,
    1,
  );
  assert.equal(one.plan.statistics.requiredEntityCount, 1);
  assert.equal(
    one.plan.rooms.find((r) => r.roomThemeId === "treasury")!
      .requiredContents[0].quantity,
    10,
  );
  assert.equal(one.plan.topologyFeasibility.physicalPlacement, "not-evaluated");
  assert.ok(!("dungeon" in one));
  assert.ok(!("position" in one.plan.rooms[0]));
  assert.ok(Object.isFrozen(one.plan.rooms[0].pieceCandidates));
  const restored = await buildGenerationContext(
    await parseRecipeJson(JSON.stringify(await buildRecipeExport(recipe))),
  );
  assert.equal(restored.status, "ready");
  if (restored.status !== "ready") return;
  assert.equal(
    canonicalSerialize(
      success(await generateRoomComposition(restored.context)).plan,
    ),
    canonicalSerialize(one.plan),
  );
});
test("fixed count and a single mandatory candidate consume no random words and retain Piece rotations", async () => {
  const c = await compositionContext((p, s) => {
    s.roomThemes = s.roomThemes.slice(0, 1);
    p.roomComposition.roomThemeRules = [required("a", 3, 3)];
  });
  const r = success(await generateRoomComposition(c));
  assert.equal(r.metrics.randomWords, 0);
  assert.equal(r.metrics.roomCountRandomWords, 0);
  assert.equal(r.plan.statistics.requiredRoomCount, 3);
  assert.deepEqual(
    r.plan.rooms.map((r) => r.key),
    ["room-0001", "room-0002", "room-0003"],
  );
  assert.equal(r.plan.rooms[0].pieceCandidates[0].variants.length, 4);
  assert.equal(r.plan.rooms[0].pieceCandidates[0].weight, 1);
});
test("required zero-weight rooms survive optional draws and maximum counts never increase", async () => {
  const c = await compositionContext((p) => {
    p.scale.roomCount = { min: 5, max: 5 };
    p.roomComposition.roomThemeRules = [
      required("a", 1, 1, 0),
      required("b", 1, 2, 1),
      required("c", 0, 2, 2),
    ];
  });
  const r = success(await generateRoomComposition(c));
  const counts = new Map(
    r.plan.statistics.roomThemeCounts.map((r) => [r.roomThemeId, r.count]),
  );
  assert.deepEqual(
    [...counts],
    [
      ["a", 1],
      ["b", 2],
      ["c", 2],
    ],
  );
  assert.equal(r.plan.rooms.filter((r) => r.origin === "required").length, 2);
});
test("required adjacency adds eligible weight-zero targets with explicit provenance", async () => {
  const c = await compositionContext((p) => {
    p.scale.roomCount = { min: 2, max: 2 };
    p.roomComposition.defaultRoomThemeWeight = 0;
    p.roomComposition.roomThemeRules = [
      required("a", 1, 1),
      required("b", 0, 1),
    ];
    p.roomComposition.adjacencyRules = [
      {
        id: "a-b",
        sourceRoomThemeId: "a",
        targetRoomThemeId: "b",
        relation: "required",
      },
    ];
  });
  const r = success(await generateRoomComposition(c));
  assert.equal(r.plan.rooms[1].roomThemeId, "b");
  assert.deepEqual(r.plan.rooms[1].reason, {
    type: "required-adjacency",
    ruleIds: ["a-b"],
  });
  assert.equal(r.metrics.randomWords, 0);
});
test("dependency closure supports chains, cycles, and shared targets without adding one per source", async () => {
  const cases: CompositionFixtureChange[] = [
    (p) => {
      p.roomComposition.roomThemeRules = [
        required("a", 1, 1),
        required("b", 0, 1),
        required("c", 0, 1),
      ];
      p.roomComposition.adjacencyRules = [
        {
          id: "ab",
          sourceRoomThemeId: "a",
          targetRoomThemeId: "b",
          relation: "required",
        },
        {
          id: "bc",
          sourceRoomThemeId: "b",
          targetRoomThemeId: "c",
          relation: "required",
        },
      ];
    },
    (p) => {
      p.scale.roomCount = { min: 2, max: 2 };
      p.roomComposition.roomThemeRules = [
        required("a", 1, 1),
        required("b", 0, 1),
      ];
      p.roomComposition.adjacencyRules = [
        {
          id: "ab",
          sourceRoomThemeId: "a",
          targetRoomThemeId: "b",
          relation: "required",
        },
        {
          id: "ba",
          sourceRoomThemeId: "b",
          targetRoomThemeId: "a",
          relation: "required",
        },
      ];
    },
    (p) => {
      p.roomComposition.roomThemeRules = [
        required("a", 2, 2),
        required("b", 0, 1),
      ];
      p.roomComposition.adjacencyRules = [
        {
          id: "ab",
          sourceRoomThemeId: "a",
          targetRoomThemeId: "b",
          relation: "required",
        },
      ];
    },
  ];
  for (const change of cases) {
    const c = await compositionContext((p, s) => {
      p.roomComposition.defaultRoomThemeWeight = 0;
      change(p, s);
    });
    const r = success(await generateRoomComposition(c));
    assert.equal(validateRoomCompositionPlan(c, r.plan).valid, true);
    assert.equal(r.plan.rooms.filter((r) => r.roomThemeId === "b").length, 1);
  }
});
test("same-theme adjacency requires another room and cannot use a self edge", async () => {
  const c = await compositionContext((p, s) => {
    s.roomThemes = s.roomThemes.slice(0, 1);
    p.scale.roomCount = { min: 2, max: 2 };
    p.roomComposition.roomThemeRules = [required("a", 1, 2)];
    p.roomComposition.adjacencyRules = [
      {
        id: "aa",
        sourceRoomThemeId: "a",
        targetRoomThemeId: "a",
        relation: "required",
      },
    ];
  });
  const r = success(await generateRoomComposition(c));
  assert.equal(r.plan.rooms.length, 2);
  assert.equal(r.plan.adjacencyRequirements[0].allowSelfConnection, false);
  assert.equal(r.plan.statistics.adjacencyRequiredRoomCount, 1);
});
test("optional dependency overflow excludes that branch, preserving alternate candidates", async () => {
  const c = await compositionContext((p) => {
    p.scale.roomCount = { min: 1, max: 1 };
    p.roomComposition.roomThemeRules = [
      required("a", 0, 1, 100),
      required("b", 0, 1, 0),
      required("c", 0, 1, 1),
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
  const r = success(await generateRoomComposition(c));
  assert.equal(r.plan.rooms[0].roomThemeId, "c");
});
test("optional conflicting or self-impossible themes can be absent without invalidating the Context", async () => {
  for (const kind of ["conflict", "self"]) {
    const c = await compositionContext((p) => {
      p.roomComposition.roomThemeRules = [
        required("a", 0, 1, 1),
        required("b", 0, 3, 1),
        required("c", 0, 3, 0),
      ];
      p.roomComposition.adjacencyRules =
        kind === "conflict"
          ? [
              {
                id: "ab",
                sourceRoomThemeId: "a",
                targetRoomThemeId: "b",
                relation: "required",
              },
              {
                id: "noab",
                sourceRoomThemeId: "b",
                targetRoomThemeId: "a",
                relation: "forbidden",
              },
            ]
          : [
              {
                id: "aa",
                sourceRoomThemeId: "a",
                targetRoomThemeId: "a",
                relation: "required",
              },
            ];
    });
    const r = success(await generateRoomComposition(c));
    assert.equal(r.plan.rooms.filter((r) => r.roomThemeId === "a").length, 0);
  }
});
test("forbidden neighbors may coexist through another theme; isolated allowed graphs are rejected", async () => {
  const change: CompositionFixtureChange = (p) => {
    p.roomComposition.roomThemeRules = [
      required("a", 1, 1),
      required("b", 1, 1),
      required("c", 1, 1),
    ];
    p.roomComposition.adjacencyRules = [
      {
        id: "ac",
        sourceRoomThemeId: "a",
        targetRoomThemeId: "c",
        relation: "forbidden",
      },
    ];
  };
  const c = await compositionContext(change);
  success(await generateRoomComposition(c));
  const bad = await compositionContext((p, s) => {
    change(p, s);
    p.roomComposition.adjacencyRules.push({
      id: "ab",
      sourceRoomThemeId: "a",
      targetRoomThemeId: "b",
      relation: "forbidden",
    });
  });
  const r = await generateRoomComposition(bad);
  assert.equal(r.status, "proven-impossible");
  assert.ok(
    r.diagnostics.some(
      (d) => d.code === "COMPOSITION_POTENTIAL_GRAPH_DISCONNECTED",
    ),
  );
});
test("soft adjacency never forces zero-weight themes", async () => {
  const c = await compositionContext((p) => {
    p.roomComposition.roomThemeRules = [
      required("a", 3, 3),
      required("b", 0, 3),
    ];
    p.roomComposition.adjacencyRules = [
      {
        id: "prefer",
        sourceRoomThemeId: "a",
        targetRoomThemeId: "b",
        relation: "preferred",
      },
      {
        id: "avoid",
        sourceRoomThemeId: "a",
        targetRoomThemeId: "a",
        relation: "discouraged",
      },
    ];
  });
  const r = success(await generateRoomComposition(c));
  assert.equal(r.plan.statistics.adjacencyRequiredRoomCount, 0);
  assert.equal(
    r.plan.rooms.every((r) => r.roomThemeId === "a"),
    true,
  );
  assert.equal(r.plan.adjacencyRequirements.length, 2);
});
test("zero-port Pieces are eligible only when selecting one room", async () => {
  const c = await compositionContext((p, s) => {
    p.scale.roomCount = { min: 1, max: 3 };
    s.pieces = [compositionPiece("no-ports", 1, 1, 0)];
  });
  const r = success(await generateRoomComposition(c));
  assert.equal(r.plan.roomCount, 1);
  assert.equal(r.metrics.roomCountRandomWords, 0);
  assert.equal(r.plan.rooms[0].capabilities.maxDegree, 0);
  const bad = await compositionContext((p, s) => {
    s.pieces = [compositionPiece("no-ports", 1, 1, 0)];
  });
  assert.equal(
    (await generateRoomComposition(bad)).status,
    "proven-impossible",
  );
});
test("Connector kinds follow current manual semantics; rotation retains transformed directions and positions", async () => {
  const c = await compositionContext((p, s) => {
    p.scale.roomCount = { min: 1, max: 1 };
    s.pieces = [compositionPiece("rotated", 2, 4, 4)];
    for (const port of s.pieces[0].connectors) port.kind = "secret";
    p.placement.allowedRotations = [90];
    p.scale.maxMapWidthCells = 4;
    p.scale.maxMapHeightCells = 2;
  });
  const r = success(await generateRoomComposition(c)),
    v = r.plan.rooms[0].pieceCandidates[0].variants[0];
  assert.equal(v.rotation, 90);
  assert.equal(v.boundingWidth, 4);
  assert.equal(v.boundingHeight, 2);
  assert.equal(v.normalConnectorCapacity, 4);
  assert.equal(v.connectors[0].direction, "east");
  assert.equal(v.connectors[0].kind, "secret");
});
test("required target Connector capacity adds enough shared rooms and respects maxCount", async () => {
  const c = await compositionContext((p, s) => {
    p.scale.roomCount = { min: 4, max: 4 };
    p.roomComposition.defaultRoomThemeWeight = 0;
    p.roomComposition.roomThemeRules = [
      required("a", 2, 2),
      required("b", 0, 2),
    ];
    p.roomComposition.adjacencyRules = [
      {
        id: "ab",
        sourceRoomThemeId: "a",
        targetRoomThemeId: "b",
        relation: "required",
      },
    ];
    s.pieces = [
      compositionPiece("one", 1, 1, 1),
      compositionPiece("four", 2, 2, 4),
    ];
    s.roomThemes.find((t) => t.id === "b")!.pieceSelection = {
      mode: "explicit",
      includePieceIds: ["one"],
      excludePieceIds: [],
      tags: { allOf: [], anyOf: [], noneOf: [] },
    };
  });
  const r = success(await generateRoomComposition(c));
  assert.equal(r.plan.rooms.filter((r) => r.roomThemeId === "b").length, 2);
  assert.equal(r.plan.statistics.adjacencyRequiredRoomCount, 2);
});
test("area and degree are evaluated on the same Piece choices", async () => {
  const c = await compositionContext((p, s) => {
    p.scale.roomCount = { min: 4, max: 4 };
    p.scale.maxTotalOccupiedRoomCells = 8;
    p.roomComposition.defaultRoomThemeWeight = 0;
    p.roomComposition.roomThemeRules = [
      required("a", 1, 1),
      required("b", 1, 1),
      required("c", 2, 2),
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
        relation: "required",
      },
    ];
    s.pieces = [
      compositionPiece("small", 1, 1, 1),
      compositionPiece("large", 3, 2, 4),
    ];
  });
  const r = await generateRoomComposition(c);
  assert.equal(r.status, "proven-impossible");
  assert.ok(
    r.diagnostics.some((d) => d.code === "COMPOSITION_OCCUPIED_CELL_LIMIT"),
  );
});
test("minimum additional connections require endpoints but do not require realizing the entire range", async () => {
  const c = await compositionContext((p, s) => {
    p.topology.additionalConnectionCount = { min: 0, max: 4 };
    s.pieces = [compositionPiece("two", 1, 1, 2)];
  });
  success(await generateRoomComposition(c));
  const bad = await compositionContext((p, s) => {
    p.scale.roomCount = { min: 4, max: 4 };
    p.topology.additionalConnectionCount = { min: 2, max: 3 };
    s.pieces = [compositionPiece("two", 1, 1, 2)];
  });
  assert.equal(
    (await generateRoomComposition(bad)).status,
    "proven-impossible",
  );
});
test("required Entity limit counts entries rather than quantity", async () => {
  const setup: CompositionFixtureChange = (p, s) => {
    s.roomThemes = s.roomThemes.slice(0, 1);
    s.roomThemes[0].requiredContents = [
      {
        id: "req",
        contentId: "content-altar",
        expectedKind: "object",
        quantity: 100,
        customName: "",
        publicDescription: "",
        gmNotes: "",
        visibility: "gm-only",
      },
    ];
  };
  const c = await compositionContext((p, s) => {
    setup(p, s);
    p.limits.maxTotalEntities = 3;
  });
  assert.equal(
    success(await generateRoomComposition(c)).plan.statistics
      .requiredEntityCount,
    3,
  );
  const bad = await compositionContext((p, s) => {
    setup(p, s);
    p.limits.maxTotalEntities = 2;
  });
  assert.equal(
    (await generateRoomComposition(bad)).status,
    "proven-impossible",
  );
});
test("unresolved/filtered required Content blocks preparation; invalid optional themes are never revived by weights", async () => {
  const prepared = await prepareCompositionFixture((p, s) => {
    p.roomComposition.roomThemeRules = [required("a", 1, 1)];
    s.roomThemes[0].requiredContents = [
      {
        id: "req",
        contentId: "missing",
        expectedKind: "object",
        quantity: 1,
        customName: "",
        publicDescription: "",
        gmNotes: "",
        visibility: "gm-only",
      },
    ];
  });
  assert.equal(prepared.status, "invalid-input");
  const c = await compositionContext((p, s) => {
    s.roomThemes[0].pieceSelection.mode = "none";
    p.roomComposition.roomThemeRules = [
      required("a", 0, 3, 99999),
      required("b", 0, 3, 1),
    ];
  });
  assert.equal(
    success(await generateRoomComposition(c)).plan.rooms.some(
      (r) => r.roomThemeId === "a",
    ),
    false,
  );
});
test("unthemed rooms are explicit, weighted and have no room-theme requirements", async () => {
  const c = await compositionContext((p, s) => {
    p.roomComposition.allowUnthemedRooms = true;
    s.roomThemes = [];
  });
  const r = success(await generateRoomComposition(c));
  assert.equal(r.plan.statistics.unthemedRoomCount, 3);
  assert.equal(r.plan.statistics.weightedRoomCount, 3);
  for (const room of r.plan.rooms) {
    assert.equal(room.roomThemeId, null);
    assert.equal(room.origin, "unthemed");
    assert.deepEqual(room.requiredContents, []);
  }
});
test("work budgets are shared, monotonic, atomic, and never refunded on failure", async () => {
  const c = await compositionContext(),
    budget = createGenerationWorkBudget(20);
  const r = await generateRoomComposition(c, { budget });
  assert.equal(r.status, "budget-exceeded");
  assert.equal(budget.used, r.metrics.workUnits);
  assert.ok(budget.used <= 20);
  const used = budget.used;
  const again = await generateRoomComposition(c, { budget });
  assert.equal(again.status, "budget-exceeded");
  assert.ok(budget.used >= used);
  assert.equal(budget.consume(100), false);
  assert.throws(() => budget.consume(-1));
  assert.throws(() => createGenerationWorkBudget(-1));
});
test("cancellation and invalid options return no partial Plan", async () => {
  const c = await compositionContext();
  for (const [options, status] of [
    [{ signal: { aborted: true } }, "cancelled"],
    [{ attemptIndex: -1 }, "invalid-input"],
    [{ attemptIndex: 1.5 }, "invalid-input"],
    [{ budget: { consume: () => true } }, "invalid-input"],
  ] as const) {
    const r = await generateRoomComposition(c, options as never);
    assert.equal(r.status, status);
    assert.ok(!("plan" in r));
  }
  const r = await generateRoomComposition({} as never);
  assert.equal(r.status, "invalid-input");
});
test("Recipe seed, attempt and other streams remain isolated; time and UUID are not consulted", async () => {
  const c = await compositionContext(),
    first = success(await generateRoomComposition(c, { attemptIndex: 7 }));
  const other = await c.randomStreams.create(["placement"]);
  for (let i = 0; i < 20; i++) other.nextUint32();
  const beforeDate = Date.now,
    beforeUuid = crypto.randomUUID;
  Date.now = () => {
    throw new Error("clock accessed");
  };
  crypto.randomUUID = () => {
    throw new Error("uuid accessed");
  };
  try {
    assert.deepEqual(
      success(await generateRoomComposition(c, { attemptIndex: 7 })),
      first,
    );
  } finally {
    Date.now = beforeDate;
    crypto.randomUUID = beforeUuid;
  }
  const graphA = await c.randomStreams.create(["graph"]),
    graphB = await c.randomStreams.create(["graph"]);
  assert.equal(graphA.nextUint32(), graphB.nextUint32());
});
