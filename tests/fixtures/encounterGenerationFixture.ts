import assert from "node:assert/strict";
import { newContent } from "../../src/model/content";
import type { ContentKind } from "../../src/model/content";
import {
  newEncounterTemplate,
  newEncounterEntry,
  newEncounterRole,
  normalizeEncounterTemplate,
} from "../../src/model/encounter/template";
import type {
  EncounterTemplate,
  EncounterContentEntry,
} from "../../src/model/encounter/template";
import { compositionTimestamp } from "./compositionFixture";
import { factionLineFixture } from "./factionGenerationFixture";
import type { GenerationInputSnapshot } from "../../src/model/generation/snapshot";
import { CONTENT_KINDS } from "../../src/model/content";
import { generateFactionTerritories } from "../../src/model/generation/factions";
export const generationContent = (
  kind: ContentKind,
  id = `content-${kind}`,
) => ({
  ...newContent(kind),
  id,
  name: id,
  createdAt: compositionTimestamp,
  updatedAt: compositionTimestamp,
});
export const generationEntry = (
  id = "guard",
  kind: ContentKind = "monster",
  required = true,
): EncounterContentEntry => ({
  ...newEncounterEntry(),
  id,
  label: id,
  kind,
  required,
  quantity: { min: 2, max: 4 },
  source: { mode: "fixed", contentId: `content-${kind}` },
});
export function generationEncounter(id = "patrol"): EncounterTemplate {
  const t = {
    ...newEncounterTemplate(),
    id,
    name: id,
    createdAt: compositionTimestamp,
    updatedAt: compositionTimestamp,
  };
  t.applicability.dungeonThemeSelection.mode = "all";
  t.applicability.roomThemeSelection.mode = "all";
  t.entries = [generationEntry()];
  return normalizeEncounterTemplate(t);
}
export function generationRole(
  id = "controller",
  type:
    | "room-controller"
    | "room-contender"
    | "any-faction" = "room-controller",
  required = true,
) {
  return { ...newEncounterRole(), id, name: id, bindingType: type, required };
}
export function enableEncounterInput(input: GenerationInputSnapshot) {
  for (const kind of CONTENT_KINDS)
    if (!input.contents.some((c) => c.id === `content-${kind}`))
      input.contents.push(generationContent(kind));
  input.encounters = [generationEncounter()];
  input.dungeonThemeSnapshot!.encounterSelection.mode = "all";
  for (const t of input.roomThemes) t.encounterSelection.mode = "all";
  for (const f of input.factions) f.encounterSelection.mode = "all";
  Object.assign(input.profileSnapshot.encounters, {
    enabled: true,
    roomEncounterChance: 1,
    encountersPerSelectedRoom: { min: 1, max: 1 },
  });
}
export async function encounterLineFixture(
  n = 4,
  change?: (input: GenerationInputSnapshot) => void,
  seed = "encounter-line",
) {
  const x = await factionLineFixture(
      n,
      (i) => {
        enableEncounterInput(i);
        change?.(i);
      },
      seed,
    ),
    f = await generateFactionTerritories(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
    );
  assert.equal(f.status, "success", JSON.stringify(f));
  if (f.status !== "success") throw Error();
  return { ...x, factions: f.plan };
}
