import {
  assertRandomVersion,
  generateRandomSeed,
  normalizeSeed,
  RANDOM_VERSION,
  sha256,
} from "../random";
import type { RandomVersion } from "../random";
import { canonicalSerialize, CANONICAL_VERSION, deepFreeze } from "./canonical";
import { GENERATION_LIMITS, record } from "./profile";
import { normalizeInputSnapshot } from "./snapshot";
import type { GenerationInputSnapshot } from "./snapshot";
import { rejectDuplicateJsonKeys } from "../../content/contentJson";
import { themeText } from "../dungeonTheme";
import { GenerationInputError } from "./errors";

export const RECIPE_VERSION = "1.0.0";
export const GENERATOR_VERSION = "generation-input-v1-dev";
export interface InputFingerprint {
  algorithm: "sha256";
  canonicalVersion: typeof CANONICAL_VERSION;
  value: string;
}
/** Version strings remain inspectable, but execution requires exact supported versions. */
export interface GenerationRecipe {
  schemaVersion: typeof RECIPE_VERSION;
  seed: string;
  randomVersion: { [Key in keyof RandomVersion]: string };
  generatorVersion: string;
  inputFingerprint: InputFingerprint;
  inputSnapshot: GenerationInputSnapshot;
  sourceProfileId: string;
  sourceDungeonThemeId?: string;
}
export async function fingerprintInput(
  snapshot: GenerationInputSnapshot,
): Promise<InputFingerprint> {
  const digest = await sha256(
    new TextEncoder().encode(canonicalSerialize(snapshot)),
  );
  return {
    algorithm: "sha256",
    canonicalVersion: CANONICAL_VERSION,
    value: Array.from(digest, (v) => v.toString(16).padStart(2, "0")).join(""),
  };
}
export async function createGenerationRecipe(
  value: unknown,
  seed?: string,
): Promise<GenerationRecipe> {
  const snapshot = normalizeInputSnapshot(value);
  return deepFreeze({
    schemaVersion: RECIPE_VERSION,
    seed: seed === undefined ? generateRandomSeed() : normalizeSeed(seed),
    randomVersion: { ...RANDOM_VERSION },
    generatorVersion: GENERATOR_VERSION,
    inputFingerprint: await fingerprintInput(snapshot),
    inputSnapshot: snapshot,
    sourceProfileId: snapshot.profileSnapshot.id,
    ...(snapshot.dungeonThemeSnapshot
      ? { sourceDungeonThemeId: snapshot.dungeonThemeSnapshot.id }
      : {}),
  });
}
export async function validateGenerationRecipe(
  value: unknown,
): Promise<GenerationRecipe> {
  if (
    new TextEncoder().encode(canonicalSerialize(value)).length >
    GENERATION_LIMITS.recipeBytes
  )
    throw new Error("Recipeは32 MiBまでです。");
  const r = record(value, [
    "schemaVersion",
    "seed",
    "randomVersion",
    "generatorVersion",
    "inputFingerprint",
    "inputSnapshot",
    "sourceProfileId",
    "sourceDungeonThemeId",
  ]);
  if (r.schemaVersion !== RECIPE_VERSION)
    throw new GenerationInputError(
      "UNSUPPORTED_RECIPE_VERSION",
      "未対応のRecipeバージョンです。",
    );
  const inputSnapshot = normalizeInputSnapshot(r.inputSnapshot),
    f = record(r.inputFingerprint, ["algorithm", "canonicalVersion", "value"]);
  if (
    f.algorithm !== "sha256" ||
    f.canonicalVersion !== CANONICAL_VERSION ||
    typeof f.value !== "string" ||
    !/^[0-9a-f]{64}$/.test(f.value)
  )
    throw new GenerationInputError(
      "UNSUPPORTED_FINGERPRINT_VERSION",
      "未対応または不正なFingerprintです。",
    );
  const computed = await fingerprintInput(inputSnapshot);
  if (computed.value !== f.value)
    throw new GenerationInputError(
      "INPUT_FINGERPRINT_MISMATCH",
      "INPUT_FINGERPRINT_MISMATCH: 入力のFingerprintが一致しません。",
    );
  if (
    r.sourceProfileId !== inputSnapshot.profileSnapshot.id ||
    r.sourceDungeonThemeId !== inputSnapshot.dungeonThemeSnapshot?.id
  )
    throw new Error("Recipeの参照元IDとSnapshotが一致しません。");
  const random = record(r.randomVersion, [
    "algorithm",
    "seedDerivation",
    "sampling",
  ]);
  for (const k of ["algorithm", "seedDerivation", "sampling"])
    themeText(random[k], "乱数バージョン", 100, true);
  const seed = normalizeSeed(r.seed as string);
  if (seed !== r.seed)
    throw new Error("Recipeのシードは正規化済みの値が必要です。");
  return deepFreeze({
    schemaVersion: RECIPE_VERSION,
    seed,
    randomVersion: {
      algorithm: random.algorithm as string,
      seedDerivation: random.seedDerivation as string,
      sampling: random.sampling as string,
    },
    generatorVersion: themeText(
      r.generatorVersion,
      "生成基盤バージョン",
      100,
      true,
    ),
    inputFingerprint: computed,
    inputSnapshot,
    sourceProfileId: inputSnapshot.profileSnapshot.id,
    ...(r.sourceDungeonThemeId === undefined
      ? {}
      : { sourceDungeonThemeId: r.sourceDungeonThemeId as string }),
  });
}
export function recipeCompatibility(
  recipe: GenerationRecipe,
): { code: string; message: string }[] {
  const errors: { code: string; message: string }[] = [];
  try {
    assertRandomVersion(recipe.randomVersion);
  } catch {
    errors.push({
      code: "RANDOM_VERSION_UNAVAILABLE",
      message: "この乱数バージョンは内容確認のみ可能です。",
    });
  }
  if (recipe.generatorVersion !== GENERATOR_VERSION)
    errors.push({
      code: "GENERATOR_VERSION_UNAVAILABLE",
      message: "この生成基盤バージョンは内容確認のみ可能です。",
    });
  return errors;
}
export async function parseRecipeJson(text: string): Promise<GenerationRecipe> {
  if (new TextEncoder().encode(text).length > GENERATION_LIMITS.recipeBytes)
    throw new Error("Recipeは32 MiBまでです。");
  rejectDuplicateJsonKeys(text);
  const r = record(JSON.parse(text), ["schemaVersion", "type", "recipe"]);
  if (r.schemaVersion !== RECIPE_VERSION || r.type !== "generation-recipe")
    throw new GenerationInputError(
      "UNSUPPORTED_RECIPE_VERSION",
      "未対応のRecipe形式です。",
    );
  return validateGenerationRecipe(r.recipe);
}
export async function buildRecipeExport(recipe: GenerationRecipe) {
  const data = {
    schemaVersion: RECIPE_VERSION,
    type: "generation-recipe",
    recipe: await validateGenerationRecipe(recipe),
  };
  if (
    new TextEncoder().encode(JSON.stringify(data, null, 2)).length >
    GENERATION_LIMITS.recipeBytes
  )
    throw new Error("Recipeは32 MiBまでです。");
  return data;
}
