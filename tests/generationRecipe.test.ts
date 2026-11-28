import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import {
  canonicalSerialize,
  CANONICAL_VERSION,
} from "../src/model/generation/canonical";
import { normalizeInputSnapshot } from "../src/model/generation/snapshot";
import {
  buildRecipeExport,
  createGenerationRecipe,
  fingerprintInput,
  parseRecipeJson,
  validateGenerationRecipe,
} from "../src/model/generation/recipe";
import {
  buildGenerationContext,
  buildGenerationCatalogs,
} from "../src/model/generation/context";
import { generationSnapshotFixture } from "./fixtures/generationFixture";
import { GENERATION_LIMITS } from "../src/model/generation/profile";
import { themeFixture } from "./fixtures/themeFixture";
import { sha256 } from "../src/model/random";

test("SHA-256 platform adapter matches the fixed abc reference vector", async () => {
  const bytes = await sha256(new TextEncoder().encode("abc"));
  assert.equal(
    Buffer.from(bytes).toString("hex"),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
});

test("canonical-v1 fixed golden preserves array order, Unicode and JSON number notation without mutation", () => {
  const value = {
    z: [null, true, "日本語", "e\u0301", "é", -0, 1e30, 1e-7],
    b: { z: undefined, a: [] },
    a: {},
  };
  assert.equal(CANONICAL_VERSION, "generation-canonical-v1");
  assert.equal(
    canonicalSerialize(value),
    '{"a":{},"b":{"a":[]},"z":[null,true,"日本語","é","é",0,1e+30,1e-7]}',
  );
  assert.ok(Object.hasOwn(value.b, "z"));
  assert.equal(
    canonicalSerialize({ b: 2, a: 1 }),
    canonicalSerialize({ a: 1, b: 2 }),
  );
  assert.notEqual(canonicalSerialize([1, 2]), canonicalSerialize([2, 1]));
  assert.equal(canonicalSerialize(Object.create(null)), "{}");
});
for (const [label, value] of [
  ["NaN", NaN],
  ["Infinity", Infinity],
  ["BigInt", 1n],
  ["function", () => {}],
  ["undefined", undefined],
  ["array undefined", [undefined]],
  ["hole", Array(1)],
  ["Date", new Date()],
  ["Map", new Map()],
  ["Symbol", Symbol("x")],
  ["dangerous", JSON.parse('{"__proto__":{}}')],
] as const)
  test(`canonical rejects ${label}`, () =>
    assert.throws(() => canonicalSerialize(value)));
test("canonical rejects cycles, excessive depth, symbols and accessors without invoking getters", () => {
  const cyclic: unknown[] = [];
  cyclic.push(cyclic);
  assert.throws(() => canonicalSerialize(cyclic));
  assert.throws(() => canonicalSerialize({ [Symbol("x")]: 1 }));
  let called = 0;
  assert.throws(() =>
    canonicalSerialize({
      get x() {
        called++;
        return 1;
      },
    }),
  );
  assert.equal(called, 0);
  let deep: unknown = {};
  for (let i = 0; i < 70; i++) deep = { nested: deep };
  assert.throws(() => canonicalSerialize(deep));
  const shared = { x: 1 };
  assert.equal(canonicalSerialize([shared, shared]), '[{"x":1},{"x":1}]');
});
test("snapshot normalizes libraries and string sets but retains Encounter entry evaluation order", async () => {
  const raw = structuredClone(generationSnapshotFixture());
  raw.pieces.reverse();
  raw.contents.reverse();
  raw.roomThemes[0].tags.reverse();
  raw.encounters[0].tags = ["z", "a"];
  const a = normalizeInputSnapshot(raw),
    b = normalizeInputSnapshot({
      ...raw,
      pieces: [...raw.pieces].reverse(),
      contents: [...raw.contents].reverse(),
      encounters: [{ ...raw.encounters[0], tags: ["a", "z"] }],
    });
  assert.deepEqual(a, b);
  const reversed = normalizeInputSnapshot({
    ...raw,
    encounters: [
      {
        ...raw.encounters[0],
        entries: [...raw.encounters[0].entries].reverse(),
      },
    ],
  });
  assert.notEqual(
    (await fingerprintInput(a)).value,
    (await fingerprintInput(reversed)).value,
  );
  assert.deepEqual(
    a.encounters[0].entries.map((e) => e.id),
    raw.encounters[0].entries.map((e) => e.id),
  );
});
test("snapshot and all nested catalog values are independent and runtime immutable", async () => {
  const raw = structuredClone(generationSnapshotFixture()),
    frozen = normalizeInputSnapshot(raw),
    before = canonicalSerialize(frozen);
  raw.pieces[0].cells[0].x = 999;
  raw.contents.length = 0;
  raw.profileSnapshot.name = "changed";
  assert.equal(canonicalSerialize(frozen), before);
  assert.throws(() => frozen.contents.pop());
  assert.throws(() => (frozen.profileSnapshot.scale.roomCount.min = 100));
  const result = await buildGenerationContext(
    await createGenerationRecipe(frozen, "immutable"),
  );
  assert.equal(result.status, "ready");
  if (result.status !== "ready") return;
  const map = result.context.catalogs.contents;
  assert.equal("set" in map, false);
  assert.equal("delete" in map, false);
  assert.equal("clear" in map, false);
  assert.equal([...map].length, frozen.contents.length);
  map.forEach((v, id, view) => {
    assert.equal(view, map);
    assert.equal(v, map.get(id));
    assert.ok(Object.isFrozen(v.attributes));
  });
  assert.ok(Object.isFrozen(result.context.preflight.candidates.rooms));
});
for (const key of [
  "pieces",
  "contents",
  "roomThemes",
  "factions",
  "encounters",
] as const)
  test(`snapshot rejects duplicate or invalid ${key} definitions`, () => {
    const raw = structuredClone(generationSnapshotFixture());
    assert.throws(() =>
      normalizeInputSnapshot({ ...raw, [key]: [raw[key][0], raw[key][0]] }),
    );
    assert.throws(() =>
      normalizeInputSnapshot({ ...raw, [key]: [{ id: "invalid" }] }),
    );
    assert.throws(() =>
      normalizeInputSnapshot({
        ...raw,
        [key]: Array(GENERATION_LIMITS[key] + 1).fill(raw[key][0]),
      }),
    );
  });
test("snapshot rejects unknown schema, byte limit and invalid effective settings without truncation", () => {
  const raw = structuredClone(generationSnapshotFixture());
  assert.throws(() => normalizeInputSnapshot({ ...raw, schemaVersion: "2" }));
  assert.throws(() =>
    normalizeInputSnapshot({
      ...raw,
      oversize: "x".repeat(GENERATION_LIMITS.snapshotBytes),
    }),
  );
  raw.effectiveSettings.scale.roomCount.max = 201;
  assert.throws(() => normalizeInputSnapshot(raw));
});
test("catalogs reject duplicate IDs instead of replacing a definition", () => {
  const s = generationSnapshotFixture();
  assert.throws(
    () => buildGenerationCatalogs({ ...s, pieces: [s.pieces[0], s.pieces[0]] }),
    /重複/,
  );
});
test("effective settings cannot contain changes outside the explicit override whitelist", () => {
  const raw = structuredClone(generationSnapshotFixture());
  raw.effectiveSettings.placement.roomClearanceCells++;
  assert.throws(() => normalizeInputSnapshot(raw), /許可された上書き/);
});
test("selected Dungeon Theme metadata and timestamps participate in the full snapshot fingerprint", async () => {
  const a = normalizeInputSnapshot({
      ...generationSnapshotFixture(),
      dungeonThemeSnapshot: themeFixture(),
    }),
    b = structuredClone(a);
  b.dungeonThemeSnapshot!.gmNotes += "modified";
  assert.notEqual(
    (await fingerprintInput(a)).value,
    (await fingerprintInput(normalizeInputSnapshot(b))).value,
  );
});
test("SHA-256 fingerprint covers full normalized snapshot and has independent reference hash", async () => {
  const input = generationSnapshotFixture(),
    f = await fingerprintInput(input);
  assert.equal(f.algorithm, "sha256");
  assert.equal(f.canonicalVersion, CANONICAL_VERSION);
  assert.match(f.value, /^[0-9a-f]{64}$/);
  assert.equal(
    f.value,
    createHash("sha256").update(canonicalSerialize(input)).digest("hex"),
  );
  for (const change of [
    (v: typeof input) => (v.profileSnapshot.name += "changed"),
    (v: typeof input) =>
      (v.profileSnapshot.updatedAt = "2026-12-01T00:00:00.000Z"),
    (v: typeof input) => {
      v.effectiveSettings.placement.roomClearanceCells++;
      v.profileSnapshot.placement.roomClearanceCells++;
    },
    ...(
      ["pieces", "contents", "roomThemes", "factions", "encounters"] as const
    ).map((k) => (v: typeof input) => {
      v[k][0].name += "changed";
    }),
  ]) {
    const changed = structuredClone(input);
    change(changed);
    assert.notEqual(
      (await fingerprintInput(normalizeInputSnapshot(changed))).value,
      f.value,
    );
  }
  const recipeA = await createGenerationRecipe(input, "a"),
    recipeB = await createGenerationRecipe(input, "b");
  assert.equal(recipeA.inputFingerprint.value, recipeB.inputFingerprint.value);
  assert.notEqual(recipeA.seed, recipeB.seed);
});
test("Recipe roundtrip reconstructs identical inputs, ordered candidates and RNG streams without library reads", async () => {
  const a = await createGenerationRecipe(
      generationSnapshotFixture(),
      "e\u0301",
    ),
    json = JSON.stringify(await buildRecipeExport(a)),
    b = await parseRecipeJson(json);
  assert.deepEqual(a, b);
  assert.equal(b.seed, "é");
  const one = await buildGenerationContext(a),
    two = await buildGenerationContext(b);
  assert.equal(one.status, "ready");
  assert.equal(two.status, "ready");
  if (one.status !== "ready" || two.status !== "ready") return;
  assert.deepEqual(one.context.preflight, two.context.preflight);
  assert.deepEqual(
    [...one.context.catalogs.pieces.keys()],
    [...two.context.catalogs.pieces.keys()],
  );
  const paths = [
    ["composition"],
    ["graph", "attempt-0"],
    ["placement", "room-1"],
  ];
  for (const path of paths) {
    const x = await one.context.randomStreams.create(path),
      y = await two.context.randomStreams.create(path);
    assert.deepEqual(
      Array.from({ length: 32 }, () => x.nextUint32()),
      Array.from({ length: 32 }, () => y.nextUint32()),
    );
  }
  // Asking for other streams or preparing the context never consumes this stream.
  const first = await one.context.randomStreams.create(paths[0]),
    fresh = await two.context.randomStreams.create(paths[0]);
  assert.equal(first.nextUint32(), fresh.nextUint32());
});
test("Recipe rejects mismatched fingerprints, source IDs, seed normalization, schema and JSON framing", async () => {
  const r = await createGenerationRecipe(generationSnapshotFixture(), "ok");
  for (const change of [
    (v: typeof r) => (v.inputSnapshot.contents[0].name += "tamper"),
    (v: typeof r) => (v.sourceProfileId = "other"),
    (v: typeof r) => (v.seed = "e\u0301"),
    (v: typeof r) => Object.assign(v, { schemaVersion: "2" }),
    (v: typeof r) =>
      (v.inputFingerprint.canonicalVersion =
        "future" as typeof CANONICAL_VERSION),
  ]) {
    const changed = structuredClone(r);
    change(changed);
    await assert.rejects(() => validateGenerationRecipe(changed));
    const result = await buildGenerationContext(changed);
    assert.equal(result.status, "invalid-input");
    assert.ok(!("context" in result));
  }
  for (const text of [
    "{",
    '{"schemaVersion":"1.0.0","schemaVersion":"1.0.0"}',
    JSON.stringify({
      schemaVersion: "2",
      type: "generation-recipe",
      recipe: r,
    }),
    JSON.stringify({ schemaVersion: "1.0.0", type: "dungeon", recipe: r }),
  ])
    await assert.rejects(() => parseRecipeJson(text));
});
test("unknown generator or random versions can be inspected but cannot construct a context", async () => {
  const r = structuredClone(
    await createGenerationRecipe(generationSnapshotFixture(), "versions"),
  );
  for (const key of ["generator", "random"]) {
    const changed = structuredClone(r);
    if (key === "generator") changed.generatorVersion = "future";
    else Object.assign(changed.randomVersion, { sampling: "future" });
    const read = await parseRecipeJson(
      JSON.stringify({
        schemaVersion: "1.0.0",
        type: "generation-recipe",
        recipe: changed,
      }),
    );
    const result = await buildGenerationContext(read);
    assert.equal(result.status, "invalid-input");
    assert.ok(
      result.diagnostics.some(
        (d) =>
          d.code ===
          (key === "generator"
            ? "GENERATOR_VERSION_UNAVAILABLE"
            : "RANDOM_VERSION_UNAVAILABLE"),
      ),
    );
    assert.ok(!("context" in result));
  }
});
