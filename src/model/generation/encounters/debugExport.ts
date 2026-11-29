import type { GenerationContext } from "../context";
import type { RoomPlacementPlan } from "../placement";
import type { CorridorPlan } from "../corridors";
import type { FactionTerritoryPlan } from "../factions";
import { renderFactionTerritorySvg } from "../factions/debugExport";
import { canonicalSerialize } from "../canonical";
import type { EncounterEntityPlan } from "./types";
import { GENERATION_ENTITY_LIMITS } from "./types";
const escape = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
/** GM-only artifacts. Entity annotations are room summaries, never physical Entity coordinates. */
export function exportEncounterEntityDebugJson(
  plan: EncounterEntityPlan,
): string {
  return canonicalSerialize({
    schemaVersion: "1.0.0",
    type: "encounter-entity-plan",
    audience: "gm",
    plan,
  });
}
export function renderEncounterEntitySvg(
  context: GenerationContext,
  placement: RoomPlacementPlan,
  corridors: CorridorPlan,
  factions: FactionTerritoryPlan,
  plan: EncounterEntityPlan,
): string {
  let base = renderFactionTerritorySvg(
    context,
    placement,
    corridors,
    factions,
    { view: "occupied" },
  );
  const parts: string[] = [];
  for (const room of placement.rooms) {
    const s = plan.roomSummaries.find((s) => s.roomKey === room.roomKey)!,
      anchor = room.cells[0],
      entities = plan.entities.filter((e) => e.roomKey === room.roomKey),
      title = `${room.roomKey}: Encounters ${s.encounterKeys.length}, Groups ${s.entityGroupCount}, Quantity ${s.totalQuantity}\n${entities.map((e) => `${e.kind}: ${context.catalogs.contents.get(e.contentDefinitionId)!.name} x${e.quantity} / ${e.factionKey ?? "unaffiliated"} / ${e.origin.kind}`).join("\n")}`;
    parts.push(
      `<text x="${(anchor.x + 0.5) * 24}" y="${(anchor.y + 0.95) * 24}" font-size="7" text-anchor="middle" stroke="#fff" stroke-width="2" paint-order="stroke">E${s.encounterKeys.length}/G${s.entityGroupCount}<title>${escape(title)}</title></text>`,
    );
  }
  base = base.replace(
    "GM用：勢力圏・支配領域 / 赤点線：勢力境界",
    "GM用：Encounter・Entity / 赤点線：勢力境界",
  );
  const end = base.indexOf("</svg>");
  base = base.slice(0, end) + parts.join("") + base.slice(end);
  const view = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(base)!,
    width = Number(view[1]),
    height = Number(view[2]);
  base = base
    .replace(
      `viewBox="0 0 ${width} ${height}"`,
      `viewBox="0 0 ${width} ${height + 90}"`,
    )
    .replace(
      `<rect width="${width}" height="${height}"`,
      `<rect width="${width}" height="${height + 90}"`,
    );
  const summary = `<g transform="translate(24 ${height + 20})"><text font-size="12">GM: E = Encounters; G = Entity Groups (room annotation, not Entity coordinates)</text><text y="22" font-size="12">Encounters ${plan.statistics.encounterCount} / Groups ${plan.statistics.totalEntityGroupCount} / Quantity ${plan.statistics.totalQuantity} / Required ${plan.statistics.requiredEntityGroupCount} / Encounter ${plan.statistics.encounterEntityGroupCount} / Optional ${plan.statistics.optionalEntityGroupCount}</text><text y="44" font-size="11">${escape(plan.statistics.contentKindStatistics.map((s) => `${s.kind}: ${s.entityGroupCount} groups / ${s.totalQuantity} quantity`).join("; "))}</text></g>`;
  base = base.slice(0, -6) + summary + "</svg>";
  if (
    new TextEncoder().encode(base).length > GENERATION_ENTITY_LIMITS.debugBytes
  )
    throw Error("GM SVGは2 MiBまでです。");
  return base;
}
export function renderEncounterRoomReport(
  context: GenerationContext,
  plan: EncounterEntityPlan,
): string {
  const lines = ["# Encounter & Entity Room Report (GM only)", ""];
  for (const s of plan.roomSummaries) {
    lines.push(
      `## ${s.roomKey}`,
      `Encounters: ${s.encounterKeys.length}; Entity Groups: ${s.entityGroupCount}; Quantity: ${s.totalQuantity}`,
      "",
    );
    for (const key of s.encounterKeys) {
      const e = plan.encounters.find((e) => e.key === key)!;
      lines.push(
        `- ${e.key}: ${context.catalogs.encounters.get(e.encounterTemplateId)!.name}`,
      );
      for (const b of e.roleBindings)
        lines.push(`  - Role ${b.roleId}: ${b.factionKey}`);
    }
    for (const e of plan.entities.filter((e) => e.roomKey === s.roomKey))
      lines.push(
        `- ${e.key}: ${context.catalogs.contents.get(e.contentDefinitionId)!.name} × ${e.quantity}; ${e.origin.kind}; ${e.factionKey ?? "unaffiliated"}; ${e.visibility}`,
      );
    lines.push("");
  }
  const text = lines.join("\n");
  if (
    new TextEncoder().encode(text).length > GENERATION_ENTITY_LIMITS.debugBytes
  )
    throw Error("GM Room Reportは2 MiBまでです。");
  return text;
}
