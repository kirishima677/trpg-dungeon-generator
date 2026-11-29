import assert from "node:assert/strict";
import { test } from "node:test";
import { compositionContext } from "./fixtures/compositionFixture";
import {
  generateRoomComposition,
  validateRoomCompositionPlan,
} from "../src/model/generation/composition";
import type { RoomCompositionPlan } from "../src/model/generation/composition";
import { canonicalSerialize } from "../src/model/generation/canonical";
const context = await compositionContext((p, s) => {
  p.roomComposition.roomThemeRules = [
    { id: "ra", roomThemeId: "a", minCount: 1, maxCount: 1, weight: 0 },
    { id: "rb", roomThemeId: "b", minCount: 0, maxCount: 3, weight: 1 },
  ];
  s.roomThemes[0].requiredContents = [
    {
      id: "req",
      contentId: "content-altar",
      expectedKind: "object",
      quantity: 7,
      customName: "",
      publicDescription: "",
      gmNotes: "",
      visibility: "gm-only",
    },
  ];
});
const result = await generateRoomComposition(context);
assert.equal(result.status, "success");
if (result.status !== "success") throw new Error("fixture failed");
const plan = result.plan;
test("standalone validator is pure and consumes no random words", () => {
  const before = canonicalSerialize(context.recipe),
    p = canonicalSerialize(plan),
    v = validateRoomCompositionPlan(context, plan);
  assert.equal(v.valid, true);
  assert.equal(v.metrics.randomWords, 0);
  assert.equal(canonicalSerialize(context.recipe), before);
  assert.equal(canonicalSerialize(plan), p);
});
const mutations: [string, (p: RoomCompositionPlan) => void][] = [
  ["duplicate room key", (p) => (p.rooms[1].key = p.rooms[0].key)],
  ["missing room theme", (p) => (p.rooms[0].roomThemeId = "missing")],
  ["missing piece", (p) => (p.rooms[0].pieceCandidates[0].pieceId = "missing")],
  ["zero piece weight", (p) => (p.rooms[0].pieceCandidates[0].weight = 0)],
  [
    "bad rotation",
    (p) =>
      Object.assign(p.rooms[0].pieceCandidates[0].variants[0], {
        rotation: 45,
      }),
  ],
  ["empty rotations", (p) => (p.rooms[0].pieceCandidates[0].variants = [])],
  [
    "connector count",
    (p) => (p.rooms[0].pieceCandidates[0].variants[0].connectorCapacity = 99),
  ],
  [
    "connector direction",
    (p) =>
      (p.rooms[0].pieceCandidates[0].variants[0].connectors[0].direction =
        "south"),
  ],
  [
    "connector kind",
    (p) =>
      (p.rooms[0].pieceCandidates[0].variants[0].connectors[0].kind = "secret"),
  ],
  ["area count", (p) => p.rooms[0].pieceCandidates[0].occupiedCellCount++],
  ["capabilities", (p) => p.rooms[0].capabilities.maxDegree++],
  ["required content", (p) => (p.rooms[0].requiredContents = [])],
  ["quantity", (p) => p.rooms[0].requiredContents[0].quantity++],
  ["fingerprint", (p) => (p.inputFingerprint.value = "0".repeat(64))],
  [
    "composition version",
    (p) => Object.assign(p, { compositionVersion: "future" }),
  ],
  ["schema version", (p) => Object.assign(p, { schemaVersion: "future" })],
  ["seed", (p) => (p.execution.seed = "other")],
  ["random version", (p) => (p.execution.randomVersion.sampling = "other")],
  ["generator version", (p) => (p.execution.generatorVersion = "future")],
  ["bad attempt", (p) => (p.execution.attemptIndex = -1)],
  ["room count", (p) => p.roomCount++],
  ["required origin", (p) => (p.rooms[0].origin = "weighted-selection")],
  ["required rule", (p) => (p.rooms[0].requiredRuleId = "other")],
  ["provenance", (p) => (p.rooms[0].reason = { type: "weighted-selection" })],
  ["statistics", (p) => p.statistics.requiredRoomCount++],
  [
    "topology aggregate",
    (p) => p.topologyFeasibility.availableEndpointUpperBound++,
  ],
  [
    "adjacency injection",
    (p) =>
      p.adjacencyRequirements.push({
        ruleId: "missing",
        relation: "required",
        sourceRoomKeys: ["room-0001"],
        targetRoomKeys: ["room-0002"],
        allowSelfConnection: false,
      }),
  ],
  [
    "max count",
    (p) => {
      p.rooms[1].roomThemeId = "a";
    },
  ],
  ["unknown property", (p) => Object.assign(p, { storedRoomId: "not-plan" })],
];
for (const [name, change] of mutations)
  test(`Plan validation detects ${name}`, () => {
    const p = structuredClone(plan);
    change(p);
    const before = canonicalSerialize(p);
    assert.equal(validateRoomCompositionPlan(context, p).valid, false, name);
    assert.equal(canonicalSerialize(p), before);
  });
test("malformed Plans and non-built Contexts fail without throwing", () => {
  for (const p of [null, {}, [], { rooms: [] }, "bad"])
    assert.equal(validateRoomCompositionPlan(context, p).valid, false);
  assert.equal(validateRoomCompositionPlan({} as never, plan).valid, false);
});
