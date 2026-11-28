import assert from "node:assert/strict";
import { test } from "node:test";
import {
  GENERATION_PRESETS,
  newGenerationProfile,
  normalizeProfile,
  normalizeProfileDraft,
  duplicateGenerationProfile,
  settingsOf,
  normalizeEffectiveSettings,
  SEARCH_LIMITS,
} from "../src/model/generation/profile";
import {
  applyGenerationOverrides,
  normalizeGenerationRequest,
} from "../src/model/generation/request";
import {
  toProfileForm,
  fromProfileForm,
  patchProfileForm,
} from "../src/generation/profileForm";
import {
  buildProfileExport,
  parseProfileJson,
} from "../src/generation/profileJson";
import { generationProfileFixture } from "./fixtures/generationFixture";
import { canonicalSerialize } from "../src/model/generation/canonical";

test("defaults and four immutable presets preserve configured room/graph/faction ranges", () => {
  const p = generationProfileFixture();
  assert.equal(p.limits.maxTotalEntities, 500);
  assert.equal(p.contents.placeRequiredRoomContents, true);
  assert.equal(p.topology.requireConnected, true);
  assert.deepEqual(
    GENERATION_PRESETS.map((p) => [
      p.scale.roomCount.min,
      p.scale.roomCount.max,
    ]),
    [
      [5, 8],
      [10, 20],
      [20, 40],
      [40, 80],
    ],
  );
  for (const preset of GENERATION_PRESETS) {
    assert.deepEqual(normalizeProfile(preset), preset);
    assert.ok(Object.isFrozen(preset.topology));
    assert.equal(preset.roomComposition.roomThemeRules.length, 0);
    assert.equal(preset.factions.factionWeights.length, 0);
  }
  assert.notEqual(newGenerationProfile().id, newGenerationProfile().id);
});
test("duplicate replaces profile and internal rule IDs, preserving external references and metadata content", () => {
  const p = generationProfileFixture();
  p.roomComposition.roomThemeRules = [
    { id: "rule", roomThemeId: "external", minCount: 1, weight: 0 },
  ];
  p.roomComposition.adjacencyRules = [
    {
      id: "adj",
      sourceRoomThemeId: "external",
      targetRoomThemeId: "other",
      relation: "preferred",
    },
  ];
  p.placement.pieceWeights = [{ definitionId: "piece", weight: 10 }];
  const copy = duplicateGenerationProfile(p);
  assert.notEqual(copy.id, p.id);
  assert.notEqual(copy.roomComposition.roomThemeRules[0].id, "rule");
  assert.notEqual(copy.roomComposition.adjacencyRules[0].id, "adj");
  assert.equal(copy.roomComposition.roomThemeRules[0].roomThemeId, "external");
  assert.deepEqual(copy.placement.pieceWeights, p.placement.pieceWeights);
  assert.ok(!("createdAt" in copy));
});
const invalidCases: [
  string,
  (p: ReturnType<typeof generationProfileFixture>) => void,
][] = [
  ["room minimum", (p) => (p.scale.roomCount.min = 0)],
  ["room order", (p) => (p.scale.roomCount.min = 9)],
  ["room maximum", (p) => (p.scale.roomCount.max = 201)],
  ["map", (p) => (p.scale.maxMapWidthCells = 513)],
  ["floor area", (p) => (p.scale.maxTotalOccupiedRoomCells = 262145)],
  ["degree", (p) => (p.topology.maxRoomDegree = 0)],
  ["negative edges", (p) => (p.topology.additionalConnectionCount.min = -1)],
  ["probability", (p) => (p.topology.branchingPreference = 1.1)],
  ["nonfinite", (p) => (p.encounters.roomEncounterChance = NaN)],
  ["fractional weight", (p) => (p.placement.defaultPieceWeight = 0.5)],
  ["large weight", (p) => (p.placement.defaultPieceWeight = 2 ** 32 + 1)],
  ["negative weight", (p) => (p.factions.defaultFactionWeight = -1)],
  ["empty rotations", (p) => (p.placement.allowedRotations = [])],
  ["duplicate rotations", (p) => (p.placement.allowedRotations = [0, 0])],
  ["clearance", (p) => (p.placement.roomClearanceCells = -1)],
  ["route length", (p) => (p.routing.maxCorridorLengthCells = 4097)],
  ["route total", (p) => (p.routing.maxTotalCorridorCells = 16385)],
  ["faction count", (p) => (p.factions.factionCount.max = 51)],
  ["encounter count", (p) => (p.encounters.encountersPerSelectedRoom.max = 21)],
  ["encounter total", (p) => (p.encounters.maxTotalEncounters = 201)],
  [
    "optional quantity",
    (p) => (p.contents.optionalContentsByKind.monster.quantityPerGroup.min = 0),
  ],
  [
    "required min max",
    (p) =>
      (p.roomComposition.roomThemeRules = [
        {
          id: "x",
          roomThemeId: "external",
          minCount: 2,
          maxCount: 1,
          weight: 1,
        },
      ]),
  ],
  [
    "duplicate rule id",
    (p) =>
      (p.roomComposition.roomThemeRules = [
        { id: "x", roomThemeId: "a", minCount: 0, weight: 1 },
        { id: "x", roomThemeId: "b", minCount: 0, weight: 1 },
      ]),
  ],
  [
    "duplicate theme",
    (p) =>
      (p.roomComposition.roomThemeRules = [
        { id: "x", roomThemeId: "a", minCount: 0, weight: 1 },
        { id: "y", roomThemeId: "a", minCount: 0, weight: 1 },
      ]),
  ],
  [
    "duplicate weight",
    (p) =>
      (p.contents.contentWeights = [
        { definitionId: "a", weight: 1 },
        { definitionId: "a", weight: 2 },
      ]),
  ],
  [
    "duplicate adjacency",
    (p) =>
      (p.roomComposition.adjacencyRules = ["x", "y"].map((id) => ({
        id,
        sourceRoomThemeId: "a",
        targetRoomThemeId: "b",
        relation: "required",
      }))),
  ],
  [
    "reversed duplicate forbidden adjacency",
    (p) =>
      (p.roomComposition.adjacencyRules = [
        {
          id: "x",
          sourceRoomThemeId: "a",
          targetRoomThemeId: "b",
          relation: "forbidden",
        },
        {
          id: "y",
          sourceRoomThemeId: "b",
          targetRoomThemeId: "a",
          relation: "forbidden",
        },
      ]),
  ],
  [
    "extra content kind",
    (p) => Object.assign(p.contents.optionalContentsByKind, { unknown: {} }),
  ],
  [
    "missing kind",
    (p) => Reflect.deleteProperty(p.contents.optionalContentsByKind, "event"),
  ],
  [
    "not connected",
    (p) => Object.assign(p.topology, { requireConnected: false }),
  ],
  [
    "omit required",
    (p) => Object.assign(p.contents, { placeRequiredRoomContents: false }),
  ],
  ["unknown field", (p) => Object.assign(p, { seed: "no-profile-seed" })],
  ["oversize metadata", (p) => (p.description = "x".repeat(100001))],
  ["dates", (p) => (p.updatedAt = "not-date")],
];
for (const [label, change] of invalidCases)
  test(`profile rejects ${label} even in disabled stages`, () => {
    const p = generationProfileFixture();
    change(p);
    assert.throws(() => normalizeProfile(p));
  });
for (const [key, max] of Object.entries(SEARCH_LIMITS))
  test(`search limit ${key} enforces positive bounded integers`, () => {
    for (const value of [0, -1, 1.5, Infinity, max + 1]) {
      const p = generationProfileFixture();
      Object.assign(p.limits, { [key]: value });
      assert.throws(() => normalizeProfile(p));
    }
  });
test("normalizers retain weak references, normalize sets, and never mutate the source", () => {
  const p = generationProfileFixture();
  p.tags = ["z", " a ", "z"];
  p.placement.pieceWeights = [
    { definitionId: "z", weight: 2 },
    { definitionId: "a", weight: 0 },
  ];
  const before = structuredClone(p),
    n = normalizeProfile(p);
  assert.deepEqual(n.tags, ["a", "z"]);
  assert.equal(n.placement.pieceWeights[0].definitionId, "a");
  assert.deepEqual(p, before);
  assert.deepEqual(normalizeEffectiveSettings(settingsOf(n)), settingsOf(n));
});
test("opaque IDs containing separators cannot collide in adjacency identity", () => {
  const p = generationProfileFixture();
  p.roomComposition.adjacencyRules = [
    {
      id: "x",
      sourceRoomThemeId: "a\0b",
      targetRoomThemeId: "c",
      relation: "forbidden",
    },
    {
      id: "y",
      sourceRoomThemeId: "a",
      targetRoomThemeId: "b\0c",
      relation: "forbidden",
    },
  ];
  assert.equal(normalizeProfile(p).roomComposition.adjacencyRules.length, 2);
});
test("explicit override whitelist applies once, retains inactive settings and does not change the profile", () => {
  const p = generationProfileFixture(),
    before = structuredClone(p),
    s = applyGenerationOverrides(p, {
      roomCount: { min: 1, max: 2 },
      maxMapWidthCells: 16,
      maxMapHeightCells: 20,
      factionEnabled: true,
      encounterEnabled: true,
      optionalContentEnabled: true,
    });
  assert.equal(s.factions.enabled, true);
  assert.equal(s.encounters.enabled, true);
  assert.equal(s.contents.generateOptionalContents, true);
  assert.deepEqual(s.scale.roomCount, { min: 1, max: 2 });
  assert.deepEqual(p, before);
  for (const v of [
    { seed: "bad" },
    { scale: { roomCount: { min: 1, max: 2 } } },
    { factionEnabled: "true" },
    { maxMapWidthCells: 513 },
    { roomCount: { min: 2, max: 1 } },
    { roomCount: undefined },
  ])
    assert.throws(() => applyGenerationOverrides(p, v));
  assert.equal(
    normalizeGenerationRequest({ generationProfileId: p.id, seed: "e\u0301" })
      .seed,
    "é",
  );
  assert.throws(() =>
    normalizeGenerationRequest({ generationProfileId: p.id, seed: "" }),
  );
  assert.throws(() => normalizeGenerationRequest({}));
});
test("numeric drafts preserve intermediate invalid text, optional blanks and every settings section roundtrips", () => {
  const p = generationProfileFixture();
  p.roomComposition.roomThemeRules = [
    { id: "a", roomThemeId: "unknown", minCount: 1, maxCount: 3, weight: 2 },
  ];
  p.routing.maxCorridorLengthCells = 42;
  const f = toProfileForm(p);
  assert.deepEqual(fromProfileForm(f), normalizeProfileDraft(p));
  for (const text of ["", "-", "1e", "abc"]) {
    const edited = patchProfileForm(f, "scale.roomCount.min", text);
    assert.equal(
      (edited.fields.scale as { roomCount: { min: string } }).roomCount.min,
      text,
    );
    assert.throws(() => fromProfileForm(edited));
  }
  const blank = fromProfileForm(
    patchProfileForm(f, "routing.maxCorridorLengthCells", ""),
  );
  assert.equal(blank.routing.maxCorridorLengthCells, undefined);
});
test("profile JSON single/library includes metadata and rejects duplicate keys, versions, batches and bad structures", () => {
  const p = generationProfileFixture();
  for (const single of [true, false])
    assert.deepEqual(
      parseProfileJson(JSON.stringify(buildProfileExport([p], single))),
      [p],
    );
  for (const text of [
    "{",
    '{"schemaVersion":"1.0.0","schemaVersion":"1.0.0"}',
    JSON.stringify({
      schemaVersion: "2",
      type: "generation-profile",
      profile: p,
    }),
    JSON.stringify({
      schemaVersion: "1.0.0",
      type: "generation-profile-library",
      profiles: [p, p],
    }),
  ])
    assert.throws(() => parseProfileJson(text));
  assert.throws(() => buildProfileExport(Array(501).fill(p)));
  assert.throws(() => buildProfileExport([], true));
  assert.equal(canonicalSerialize(normalizeProfile(p)), canonicalSerialize(p));
});
