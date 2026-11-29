import type { GenerationRecipe } from "./recipe";
import { recipeCompatibility, validateGenerationRecipe } from "./recipe";
import { createRandomStreamFactory } from "../random";
import type { RandomStreamFactory } from "../random";
import { preflightGeneration } from "./preflight";
import type { GenerationDiagnostic, GenerationPreflight } from "./preflight";
import type { GenerationInputSnapshot } from "./snapshot";
import { deepFreeze } from "./canonical";
import { GenerationInputError } from "./errors";
const preparedContexts = new WeakSet<object>();
/** Contexts are runtime products; restore serialized input through the Recipe builder. */
export const isGenerationContext = (
  value: unknown,
): value is GenerationContext =>
  !!value && typeof value === "object" && preparedContexts.has(value);

/** Closure-backed map: freezing a native Map alone does not disable set/delete/clear. */
function readonlyIndex<T extends { id: string }>(
  values: readonly T[],
): ReadonlyMap<string, T> {
  const map = new Map(values.map((v) => [v.id, v]));
  if (map.size !== values.length)
    throw new GenerationInputError(
      "DUPLICATE_DEFINITION_ID",
      "Catalog内でDefinition IDが重複しています。",
    );
  const view: ReadonlyMap<string, T> = Object.freeze({
    get size() {
      return map.size;
    },
    get: (id: string) => map.get(id),
    has: (id: string) => map.has(id),
    keys: () => map.keys(),
    values: () => map.values(),
    entries: () => map.entries(),
    [Symbol.iterator]: () => map[Symbol.iterator](),
    forEach: (
      callback: (value: T, key: string, map: ReadonlyMap<string, T>) => void,
      thisArg?: unknown,
    ) => map.forEach((v, k) => callback.call(thisArg, v, k, view)),
  });
  return view;
}
export function buildGenerationCatalogs(s: GenerationInputSnapshot) {
  return Object.freeze({
    pieces: readonlyIndex(s.pieces),
    contents: readonlyIndex(s.contents),
    roomThemes: readonlyIndex(s.roomThemes),
    factions: readonlyIndex(s.factions),
    encounters: readonlyIndex(s.encounters),
  });
}
export interface GenerationContext {
  recipe: GenerationRecipe;
  settings: GenerationInputSnapshot["effectiveSettings"];
  catalogs: ReturnType<typeof buildGenerationCatalogs>;
  randomStreams: RandomStreamFactory;
  preflight: GenerationPreflight;
  diagnostics: GenerationDiagnostic[];
}
export type PrepareGenerationResult =
  | {
      status: "ready";
      context: GenerationContext;
      diagnostics: GenerationDiagnostic[];
    }
  | {
      status: "invalid-input";
      diagnostics: GenerationDiagnostic[];
      recipe?: GenerationRecipe;
    };
export function inputFailure(
  error: unknown,
  code = "INVALID_GENERATION_INPUT",
): PrepareGenerationResult {
  return {
    status: "invalid-input",
    diagnostics: [
      {
        code: error instanceof GenerationInputError ? error.code : code,
        message:
          error instanceof Error
            ? error.message
            : "生成入力を準備できませんでした。",
        severity: "error",
        category: "structure",
        stage: "input-preparation",
        state: "INVALID",
      },
    ],
  };
}
export async function buildGenerationContext(
  value: unknown,
): Promise<PrepareGenerationResult> {
  let recipe: GenerationRecipe;
  try {
    recipe = await validateGenerationRecipe(value);
  } catch (e) {
    return inputFailure(e);
  }
  const compatibility = recipeCompatibility(recipe);
  if (compatibility.length)
    return {
      status: "invalid-input",
      recipe,
      diagnostics: compatibility.map((e) => ({
        ...e,
        severity: "error",
        stage: "input-preparation",
        state: "INVALID",
        category: "evaluation",
      })),
    };
  const preflight = preflightGeneration(recipe.inputSnapshot);
  if (preflight.diagnostics.some((d) => d.severity === "error"))
    return {
      status: "invalid-input",
      recipe,
      diagnostics: preflight.diagnostics,
    };
  const context: GenerationContext = Object.freeze({
    recipe,
    settings: recipe.inputSnapshot.effectiveSettings,
    catalogs: buildGenerationCatalogs(recipe.inputSnapshot),
    randomStreams: createRandomStreamFactory(recipe.seed),
    preflight,
    diagnostics: preflight.diagnostics,
  });
  preparedContexts.add(context);
  return deepFreeze({
    status: "ready",
    context,
    diagnostics: context.diagnostics,
  });
}
