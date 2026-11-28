import "fake-indexeddb/auto";
import { performance } from "node:perf_hooks";
import { db } from "../src/db/db";
import { createGenerationProfileRepository } from "../src/repository/generationProfileRepository";
import { createGenerationInputReader } from "../src/repository/generationInputReader";
import {
  normalizeInputSnapshot,
  snapshotByteSize,
  SNAPSHOT_VERSION,
} from "../src/model/generation/snapshot";
import { canonicalSerialize } from "../src/model/generation/canonical";
import { sha256 } from "../src/model/random";
import { buildGenerationCatalogs } from "../src/model/generation/context";
import { preflightGeneration } from "../src/model/generation/preflight";
import {
  buildRecipeExport,
  createGenerationRecipe,
  parseRecipeJson,
} from "../src/model/generation/recipe";
import {
  normalizeProfileDraft,
  settingsOf,
} from "../src/model/generation/profile";
import {
  generationProfileFixture,
  generationSnapshotFixture,
} from "../tests/fixtures/generationFixture";

const repository = createGenerationProfileRepository(db, () => {}),
  reader = createGenerationInputReader();
async function milliseconds(action: () => unknown | Promise<unknown>) {
  const times: number[] = [];
  for (let n = 0; n < 3; n++) {
    const start = performance.now();
    await action();
    times.push(performance.now() - start);
  }
  return Number(times.sort((a, b) => a - b)[1].toFixed(3));
}
const results = [];
try {
  for (const [
    size,
    pieces,
    contents,
    roomThemes,
    factions,
    encounters,
    profiles,
  ] of [
    ["small", 5, 6, 3, 3, 3, 10],
    ["medium", 50, 200, 25, 25, 25, 100],
    ["large", 200, 1000, 100, 100, 100, 500],
  ] as const) {
    for (const table of db.tables) await table.clear();
    const base = generationSnapshotFixture(),
      profile = generationProfileFixture();
    profile.factions.enabled = true;
    profile.encounters.enabled = true;
    const clone = <T extends { id: string }>(
      values: readonly T[],
      count: number,
    ) =>
      Array.from({ length: count }, (_, i) => ({
        ...structuredClone(values[i % values.length]),
        id:
          i < values.length
            ? values[i].id
            : `${values[i % values.length].id}-${String(i).padStart(4, "0")}`,
      }));
    const pieceDefinitions = clone(base.pieces, pieces);
    await db.pieceLibrary.bulkAdd(pieceDefinitions.slice(base.pieces.length));
    await db.contentDefinitions.bulkAdd(clone(base.contents, contents));
    await db.roomThemes.bulkAdd(clone(base.roomThemes, roomThemes));
    await db.factionDefinitions.bulkAdd(clone(base.factions, factions));
    await db.encounterTemplates.bulkAdd(clone(base.encounters, encounters));
    await repository.saveMany(
      Array.from({ length: profiles }, (_, i) => ({
        ...profile,
        id: i ? `profile-${i}` : profile.id,
        name: `Profile ${i}`,
      })),
      "skip",
    );
    const raw = await reader.read({ generationProfileId: profile.id }),
      snapshot = normalizeInputSnapshot({
        schemaVersion: SNAPSHOT_VERSION,
        profileSnapshot: raw.profile,
        effectiveSettings: settingsOf(profile),
        pieces: raw.pieces,
        contents: raw.contents,
        roomThemes: raw.roomThemes,
        factions: raw.factions,
        encounters: raw.encounters,
      });
    const canonical = canonicalSerialize(snapshot),
      recipe = await createGenerationRecipe(snapshot, "benchmark"),
      json = JSON.stringify(await buildRecipeExport(recipe), null, 2);
    results.push({
      size,
      counts: { pieces, contents, roomThemes, factions, encounters, profiles },
      snapshotBytes: snapshotByteSize(snapshot),
      recipeBytes: new TextEncoder().encode(json).length,
      medianMs: {
        profileList: await milliseconds(() => repository.list()),
        profileSave: await milliseconds(async () => {
          const p = (await repository.get(profile.id))!;
          await repository.save(normalizeProfileDraft(p), p.updatedAt);
        }),
        consistentRead: await milliseconds(() =>
          reader.read({ generationProfileId: profile.id }),
        ),
        snapshotNormalization: await milliseconds(() =>
          normalizeInputSnapshot(snapshot),
        ),
        canonicalSerialization: await milliseconds(() =>
          canonicalSerialize(snapshot),
        ),
        sha256: await milliseconds(() =>
          sha256(new TextEncoder().encode(canonical)),
        ),
        catalogs: await milliseconds(() => buildGenerationCatalogs(snapshot)),
        preflight: await milliseconds(() => preflightGeneration(snapshot)),
        recipeExport: await milliseconds(() => buildRecipeExport(recipe)),
        recipeImport: await milliseconds(() => parseRecipeJson(json)),
      },
    });
  }
  process.stdout.write(
    JSON.stringify(
      {
        environment: {
          node: process.version,
          platform: process.platform,
          arch: process.arch,
          storage: "fake-indexeddb; single process",
          samples: 3,
          statistic: "median; observational, no CI time threshold",
        },
        results,
      },
      null,
      2,
    ) + "\n",
  );
} finally {
  await db.delete();
}
