import {
  newGenerationProfile,
  normalizeProfileDraft,
} from "../model/generation/profile";
import type { GenerationProfileDraft } from "../model/generation/profile";
import { formatStringList, parseStringList } from "../utils/stringList";

export interface ProfileForm {
  fields: Record<string, unknown>;
  tagsText: string;
}
const numericKeys = new Set([
  "weight",
  "maxCount",
  "minCount",
  "preferenceWeight",
  "maxTotalOccupiedRoomCells",
  "maxCorridorLengthCells",
  "maxTotalCorridorCells",
  "maxTotalEncounters",
]);
function collect(value: unknown) {
  if (value && typeof value === "object")
    for (const [k, v] of Object.entries(value)) {
      if (typeof v === "number") numericKeys.add(k);
      else collect(v);
    }
}
collect(newGenerationProfile());
function encode(value: unknown): unknown {
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) return value.map(encode);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, encode(v)]),
    );
  return value;
}
export function toProfileForm(value: GenerationProfileDraft): ProfileForm {
  return {
    fields: encode(normalizeProfileDraft(value)) as Record<string, unknown>,
    tagsText: formatStringList(value.tags),
  };
}
export function parseNumericText(
  value: unknown,
  optional = false,
): number | undefined {
  if (optional && value === "") return undefined;
  if (
    typeof value !== "string" ||
    !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) ||
    !Number.isFinite(Number(value))
  )
    throw new Error("数値欄には有効な数値を入力してください。");
  return Number(value);
}
const optionalKeys = new Set([
  "maxCount",
  "preferenceWeight",
  "maxTotalOccupiedRoomCells",
  "maxCorridorLengthCells",
  "maxTotalCorridorCells",
  "maxTotalEncounters",
]);
function decode(value: unknown, key = ""): unknown {
  if (numericKeys.has(key) && !Array.isArray(value))
    return parseNumericText(value, optionalKeys.has(key));
  if (key === "allowedRotations" && Array.isArray(value))
    return value.map((v) => parseNumericText(v));
  if (Array.isArray(value)) return value.map((v) => decode(v));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, decode(v, k)]),
    );
  return value;
}
export function fromProfileForm(form: ProfileForm): GenerationProfileDraft {
  return normalizeProfileDraft({
    ...(decode(form.fields) as Record<string, unknown>),
    tags: parseStringList(form.tagsText).filter(Boolean),
  });
}
export function formValue(form: ProfileForm, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>(
      (v, k) =>
        v && typeof v === "object"
          ? (v as Record<string, unknown>)[k]
          : undefined,
      form.fields,
    );
}
export function patchProfileForm(
  form: ProfileForm,
  path: string,
  value: unknown,
): ProfileForm {
  const fields = structuredClone(form.fields),
    keys = path.split(".");
  let node: Record<string, unknown> = fields;
  for (const key of keys.slice(0, -1))
    node = node[key] as Record<string, unknown>;
  node[keys.at(-1)!] = value;
  return { ...form, fields };
}
