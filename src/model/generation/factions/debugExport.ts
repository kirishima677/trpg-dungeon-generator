import type { GenerationContext } from "../context";
import type { RoomPlacementPlan } from "../placement";
import type { CorridorPlan, CorridorSvgOptions } from "../corridors";
import { renderCorridorDebugSvg } from "../corridors/debugExport";
import { FACTION_COLORS } from "../../factionState";
import { canonicalSerialize } from "../canonical";
import type { FactionTerritoryPlan } from "./types";
import { controlFactions } from "./plan";
const escape = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
/** Deliberately GM-only. There is no Player option or implicit Document conversion. */
export function exportFactionDebugJson(plan: FactionTerritoryPlan): string {
  return canonicalSerialize({
    schemaVersion: "1.0.0",
    type: "faction-territory-plan",
    audience: "gm",
    plan,
  });
}
export function renderFactionTerritorySvg(
  context: GenerationContext,
  placement: RoomPlacementPlan,
  corridors: CorridorPlan,
  plan: FactionTerritoryPlan,
  options: CorridorSvgOptions = {},
): string {
  let base = renderCorridorDebugSvg(
    context,
    placement,
    corridors,
    options,
  ).replace(
    "GM用：生成済み通路 / 灰・紫の破線は論理要求",
    "GM用：勢力圏・支配領域 / 赤点線：勢力境界",
  );
  const colors = new Map(
      plan.factions.map((f, i) => [
        f.key,
        FACTION_COLORS[i % FACTION_COLORS.length],
      ]),
    ),
    parts: string[] = [],
    roomByKey = new Map(placement.rooms.map((r) => [r.roomKey, r]));
  for (const [i, c] of plan.roomControls.entries()) {
    const room = roomByKey.get(c.roomKey)!,
      keys = controlFactions(c),
      id = `territory-hatch-${i}`;
    const title = `${c.roomKey} / ${c.status} / ${keys.join(", ")}\n${plan.statistics.factionStatistics
      .filter((f) => keys.includes(f.factionKey))
      .map(
        (f) =>
          `${f.factionKey}: controlled components=${f.territoryComponentCount}, including contested=${f.componentsWithContested}`,
      )
      .join("\n")}`;
    let fill: string = colors.get(keys[0]) ?? "#94a3b8";
    if (c.status === "contested") {
      const size = keys.length * 4;
      parts.push(
        `<defs><pattern id="${id}" width="${size}" height="${size}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">${keys.map((k, j) => `<rect x="${j * 4}" width="4" height="${size}" fill="${colors.get(k)}"/>`).join("")}</pattern></defs>`,
      );
      fill = `url(#${id})`;
    }
    for (const cell of room.cells)
      parts.push(
        `<rect x="${cell.x * 24}" y="${cell.y * 24}" width="24" height="24" fill="${fill}" fill-opacity="0.58" stroke="#475569" stroke-width="0.5"><title>${escape(title)}</title></rect>`,
      );
    const seed = plan.factions.find((f) =>
        f.territorySeedRoomKeys.includes(c.roomKey),
      ),
      hq = plan.factions.find((f) => f.headquartersRoomKey === c.roomKey),
      anchor = room.cells[0];
    parts.push(
      `<text x="${(anchor.x + 0.5) * 24}" y="${(anchor.y + 0.65) * 24}" text-anchor="middle" font-size="9" stroke="#fff" stroke-width="2" paint-order="stroke">${escape(`${seed ? "S" : ""}${hq ? "H" : ""} ${keys.map((k) => `F${Number(k.slice(8))}`).join("/") || "U"}`)}</text>`,
    );
  }
  for (const e of plan.frontiers) {
    const a = roomByKey.get(e.sourceRoomKey)!,
      b = roomByKey.get(e.targetRoomKey)!,
      ac = a.cells[0],
      bc = b.cells[0];
    parts.push(
      `<line x1="${(ac.x + 0.5) * 24}" y1="${(ac.y + 0.5) * 24}" x2="${(bc.x + 0.5) * 24}" y2="${(bc.y + 0.5) * 24}" stroke="#be123c" stroke-dasharray="2 5" opacity="0.6"><title>${escape(`${e.kind} / ${e.relation ?? "n/a"} / distance=${e.distance}`)}</title></line>`,
    );
  }
  const end = base.indexOf("</svg>");
  base = base.slice(0, end) + parts.join("") + base.slice(end);
  const view = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(base)!,
    width = Number(view[1]),
    height = Number(view[2]),
    extra = 56 + plan.factions.length * 20;
  base = base
    .replace(
      `viewBox="0 0 ${width} ${height}"`,
      `viewBox="0 0 ${width} ${height + extra}"`,
    )
    .replace(
      `<rect width="${width}" height="${height}"`,
      `<rect width="${width}" height="${height + extra}"`,
    );
  const legend = [
    `<g transform="translate(24 ${height + 18})"><text font-size="12">GM Faction Territories / S: seed / H: headquarters / U: unclaimed / stripes: contested / dotted: frontier</text>`,
  ];
  for (const [i, f] of plan.factions.entries()) {
    const name = context.catalogs.factions.get(f.factionDefinitionId)!.name,
      s = plan.statistics.factionStatistics[i];
    legend.push(
      `<text y="${24 + i * 20}" font-size="12" fill="${colors.get(f.key)}">${escape(`${f.key}: ${name} / controlled ${s.controlledRoomCount} / contested ${s.contestedRoomCount} / components ${s.territoryComponentCount}`)}</text>`,
    );
  }
  legend.push("</g>");
  base = base.slice(0, -6) + legend.join("") + "</svg>";
  if (new TextEncoder().encode(base).length > 2 * 1024 * 1024)
    throw Error("勢力圏デバッグSVGは2 MiBまでです。");
  return base;
}
