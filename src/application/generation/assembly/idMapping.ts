import { compareIds } from "../../../model/generation/canonical";
import type { IntegratedDungeonPlan } from "../../../model/generation/integrated";
import type { GenerationContext } from "../../../model/generation/context";
import type { GenerationIdFactory, GeneratedIdMapping } from "./types";
export const relationKey = (source: string, target: string) =>
  JSON.stringify([source, target].sort(compareIds));
export function buildGeneratedIdMapping(
  context: GenerationContext,
  plan: IntegratedDungeonPlan,
  factory: GenerationIdFactory,
): GeneratedIdMapping {
  const p = plan.plans,
    definitions = new Set([
      context.recipe.inputSnapshot.profileSnapshot.id,
      ...context.recipe.inputSnapshot.pieces.map((x) => x.id),
      ...context.recipe.inputSnapshot.contents.map((x) => x.id),
      ...context.recipe.inputSnapshot.roomThemes.map((x) => x.id),
      ...context.recipe.inputSnapshot.factions.map((x) => x.id),
      ...context.recipe.inputSnapshot.encounters.map((x) => x.id),
      ...(context.recipe.sourceDungeonThemeId
        ? [context.recipe.sourceDungeonThemeId]
        : []),
    ]),
    used = new Set<string>();
  const next = (kind: Parameters<GenerationIdFactory>[0], key: string) => {
    const id = factory(kind, key);
    if (
      typeof id !== "string" ||
      !id.trim() ||
      id.length > 128 ||
      used.has(id) ||
      definitions.has(id)
    )
      throw new Error("生成IDの欠落・重複・Definition IDとの衝突です。");
    used.add(id);
    return id;
  };
  const list = (kind: Parameters<GenerationIdFactory>[0], keys: string[]) =>
    Object.fromEntries(
      [...keys].sort(compareIds).map((key) => [key, next(kind, key)]),
    );
  return {
    document: next("document", "document"),
    rooms: list(
      "room",
      p.placement.rooms.map((r) => r.roomKey),
    ),
    connections: list(
      "connection",
      p.routing.connections.map((c) => c.edgeKey),
    ),
    factions: list(
      "faction",
      p.faction.factions.map((f) => f.key),
    ),
    relations: list(
      "relation",
      p.faction.relations.map((r) =>
        relationKey(r.sourceFactionKey, r.targetFactionKey),
      ),
    ),
    encounters: list(
      "encounter",
      p["encounter-entity"].encounters.map((e) => e.key),
    ),
    entities: list(
      "entity",
      p["encounter-entity"].entities.map((e) => e.key),
    ),
  };
}
export function assertGeneratedIdMapping(
  context: GenerationContext,
  plan: IntegratedDungeonPlan,
  mapping: GeneratedIdMapping,
) {
  // Replay only the stable allocation order. This checks all key sets, namespaces and globally unique IDs without generating new IDs.
  const tables = {
    room: mapping.rooms,
    connection: mapping.connections,
    faction: mapping.factions,
    relation: mapping.relations,
    encounter: mapping.encounters,
    entity: mapping.entities,
  };
  const rebuilt = buildGeneratedIdMapping(context, plan, (kind, key) =>
    kind === "document" ? mapping.document : tables[kind][key],
  );
  if (
    Object.keys(mapping).sort().join(",") !==
    Object.keys(rebuilt).sort().join(",")
  )
    throw new Error("生成ID Mappingに未知の属性があります。");
  for (const key of Object.keys(rebuilt) as (keyof GeneratedIdMapping)[])
    if (
      JSON.stringify(rebuilt[key]) !==
      JSON.stringify(
        key === "document"
          ? mapping.document
          : Object.fromEntries(
              Object.entries(mapping[key]).sort(([a], [b]) => compareIds(a, b)),
            ),
      )
    )
      throw new Error("生成ID Mappingのキー集合が一致しません。");
}
