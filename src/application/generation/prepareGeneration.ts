import type {
  GenerationInputReader,
  GenerationRequest,
} from "../../model/generation/request";
import {
  normalizeGenerationRequest,
  applyGenerationOverrides,
} from "../../model/generation/request";
import { normalizeProfile } from "../../model/generation/profile";
import { SNAPSHOT_VERSION } from "../../model/generation/snapshot";
import { createGenerationRecipe } from "../../model/generation/recipe";
import {
  buildGenerationContext,
  inputFailure,
} from "../../model/generation/context";
import type { PrepareGenerationResult } from "../../model/generation/context";

/** Persistence is injected. The engine and recipe restoration never re-read a repository. */
export async function prepareGeneration(
  value: GenerationRequest,
  reader: GenerationInputReader,
): Promise<PrepareGenerationResult> {
  let request: GenerationRequest;
  try {
    request = normalizeGenerationRequest(value);
  } catch (e) {
    return inputFailure(e, "INVALID_GENERATION_REQUEST");
  }
  let inputs: Awaited<ReturnType<GenerationInputReader["read"]>>;
  try {
    inputs = await reader.read(request);
  } catch (e) {
    return inputFailure(e, "GENERATION_INPUT_READ_FAILED");
  }
  try {
    const profile = normalizeProfile(inputs.profile);
    if (profile.id !== request.generationProfileId)
      throw new Error("指定した生成設定が見つかりません。");
    const settings = applyGenerationOverrides(profile, request.overrides);
    const recipe = await createGenerationRecipe(
      {
        schemaVersion: SNAPSHOT_VERSION,
        profileSnapshot: profile,
        effectiveSettings: settings,
        ...(inputs.dungeonTheme === undefined
          ? {}
          : { dungeonThemeSnapshot: inputs.dungeonTheme }),
        pieces: inputs.pieces,
        contents: inputs.contents,
        roomThemes: inputs.roomThemes,
        factions: inputs.factions,
        encounters: inputs.encounters,
      },
      request.seed,
    );
    if (request.dungeonThemeId !== recipe.sourceDungeonThemeId)
      throw new Error("指定したDungeon Themeが見つかりません。");
    return buildGenerationContext(recipe);
  } catch (e) {
    return inputFailure(e);
  }
}
