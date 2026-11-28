import { db } from "../db";
import type { DungeonDB } from "../db/db";
import { createDefinitionRepository } from "./definitionRepository";
import type { DefinitionRepository } from "./definitionRepository";
import {
  normalizeProfile,
  normalizeProfileDraft,
  sameProfile,
  isBuiltinProfile,
} from "../model/generation/profile";
import type {
  GenerationProfile,
  GenerationProfileDraft,
} from "../model/generation/profile";
import { checkedProfileBatch } from "../generation/profileJson";
import { publishProfileLibraryUpdate } from "../generation/profileEvents";

export type GenerationProfileRepository = DefinitionRepository<
  GenerationProfileDraft,
  GenerationProfile
>;
const editable = (id: string) => {
  if (isBuiltinProfile(id))
    throw new Error("標準設定は読み取り専用です。複製して編集してください。");
};
export function createGenerationProfileRepository(
  database: DungeonDB = db,
  notify = publishProfileLibraryUpdate,
): GenerationProfileRepository {
  const repository = createDefinitionRepository({
    database,
    table: database.generationProfiles,
    normalizeDraft: normalizeProfileDraft,
    normalize: normalizeProfile,
    same: sameProfile,
    checkedBatch: checkedProfileBatch,
    notify,
  });
  return {
    ...repository,
    save(draft, revision) {
      editable(draft.id);
      return repository.save(draft, revision);
    },
    delete(id, revision) {
      editable(id);
      return repository.delete(id, revision);
    },
    saveMany(values, policy) {
      values.forEach((p) => editable(p.id));
      return repository.saveMany(values, policy);
    },
  };
}
export const generationProfileRepository = createGenerationProfileRepository();
