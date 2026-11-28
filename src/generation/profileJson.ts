import {
  normalizeProfile,
  GENERATION_LIMITS,
  record,
} from "../model/generation/profile";
import type { GenerationProfile } from "../model/generation/profile";
import {
  rejectDuplicateJsonKeys,
  contentFilename,
} from "../content/contentJson";

export function checkedProfileBatch(value: unknown): GenerationProfile[] {
  if (!Array.isArray(value) || value.length > GENERATION_LIMITS.batch)
    throw new Error("生成設定は一度に500件までです。");
  if (
    new TextEncoder().encode(JSON.stringify(value)).length >
    GENERATION_LIMITS.importBytes
  )
    throw new Error("生成設定JSONは10 MiBまでです。");
  const profiles = value.map(normalizeProfile);
  if (new Set(profiles.map((p) => p.id)).size !== profiles.length)
    throw new Error("生成設定IDが重複しています。");
  return profiles;
}
export function buildProfileExport(
  values: GenerationProfile[],
  single = false,
) {
  const profiles = checkedProfileBatch(values);
  if (single && profiles.length !== 1)
    throw new Error("単体出力には1件を指定してください。");
  const data = single
    ? {
        schemaVersion: "1.0.0",
        type: "generation-profile",
        profile: profiles[0],
      }
    : { schemaVersion: "1.0.0", type: "generation-profile-library", profiles };
  if (
    new TextEncoder().encode(JSON.stringify(data, null, 2)).length >
    GENERATION_LIMITS.importBytes
  )
    throw new Error("生成設定JSONは10 MiBまでです。");
  return data;
}
export function parseProfileJson(text: string): GenerationProfile[] {
  if (new TextEncoder().encode(text).length > GENERATION_LIMITS.importBytes)
    throw new Error("生成設定JSONは10 MiBまでです。");
  rejectDuplicateJsonKeys(text);
  const r = record(JSON.parse(text), [
    "schemaVersion",
    "type",
    "profile",
    "profiles",
  ]);
  if (r.schemaVersion !== "1.0.0")
    throw new Error("未対応の生成設定スキーマです。");
  if (r.type === "generation-profile") return checkedProfileBatch([r.profile]);
  if (r.type === "generation-profile-library")
    return checkedProfileBatch(r.profiles);
  throw new Error("生成設定JSONの種別が不正です。");
}
export const profileFilename = (name: string) =>
  contentFilename(name).replace(/\.content\.json$/, ".generation-profile.json");
