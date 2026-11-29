import type { GenerationContext } from "../context";
import type { RoomPlacementPlan } from "./types";
import { PLACEMENT_LIMITS } from "./types";
import { directionVector } from "../../../utils/geometry";
const escape = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
export interface PlacementSvgOptions {
  grid?: boolean;
  clearance?: boolean;
  bounds?: boolean;
  connectors?: boolean;
  logicalEdges?: boolean;
  labels?: boolean;
  view?: "map" | "occupied";
}
/** GM-only native SVG. Lines denote logical demand, not generated corridors. */
export function renderRoomPlacementSvg(
  context: GenerationContext,
  plan: RoomPlacementPlan,
  options: PlacementSvgOptions = {},
): string {
  const scale = 24,
    pad = 24,
    header = 72;
  const left =
      options.view === "occupied" ? Math.max(0, plan.occupiedBounds.x - 2) : 0,
    top =
      options.view === "occupied" ? Math.max(0, plan.occupiedBounds.y - 2) : 0;
  const right =
      options.view === "occupied"
        ? Math.min(
            plan.mapBounds.width,
            plan.occupiedBounds.x + plan.occupiedBounds.w + 2,
          )
        : plan.mapBounds.width,
    bottom =
      options.view === "occupied"
        ? Math.min(
            plan.mapBounds.height,
            plan.occupiedBounds.y + plan.occupiedBounds.h + 2,
          )
        : plan.mapBounds.height;
  const mapWidth = (right - left) * scale,
    mapHeight = (bottom - top) * scale,
    w = Math.max(
      800,
      mapWidth + pad * 2 + (options.labels === false ? 0 : 420),
    ),
    h =
      header +
      Math.max(
        mapHeight,
        options.labels === false ? 0 : plan.rooms.length * 58,
      ) +
      pad;
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="GM用部屋配置デバッグ"><defs><pattern id="placement-grid" width="${scale}" height="${scale}" patternUnits="userSpaceOnUse"><path d="M ${scale} 0 H 0 V ${scale}" fill="none" stroke="#cbd5e1" stroke-width="0.6"/></pattern></defs><rect width="${w}" height="${h}" fill="#f8fafc"/><text x="24" y="24" font-size="16">GM用：部屋配置 / 論理線は通路未生成</text><text x="24" y="48" font-size="12">rooms ${plan.rooms.length} / floor ${plan.statistics.occupiedRoomCells} / clearance ${plan.constraintEvaluation.roomClearanceCells} / map ${plan.mapBounds.width}×${plan.mapBounds.height} / view ${left},${top}–${right},${bottom}</text><text x="24" y="64" font-size="11">青：床 / 黄：間隔 / 灰・紫の破線：通常・秘密の論理辺 / 青枠：外接矩形</text><svg x="${pad}" y="${header}" width="${mapWidth}" height="${mapHeight}" viewBox="${left * scale} ${top * scale} ${mapWidth} ${mapHeight}"><rect width="${plan.mapBounds.width * scale}" height="${plan.mapBounds.height * scale}" fill="${options.grid === false ? "#fff" : "url(#placement-grid)"}" stroke="#334155"/>`,
  ];
  let characters = parts[0].length;
  const append = (...chunks: string[]) => {
    for (const chunk of chunks) {
      characters += chunk.length;
      if (characters > PLACEMENT_LIMITS.debugBytes)
        throw Error("デバッグSVGの容量上限に達しました。");
      parts.push(chunk);
    }
  };
  if (options.clearance) {
    let work = 0;
    const cells = new Set<string>(),
      c = plan.constraintEvaluation.roomClearanceCells;
    for (const room of plan.rooms)
      for (const p of room.cells)
        for (let dy = -c; dy <= c; dy++)
          for (let dx = -(c - Math.abs(dy)); dx <= c - Math.abs(dy); dx++) {
            if (++work > 2_000_000)
              throw Error("間隔表示の処理上限に達しました。");
            const x = p.x + dx,
              y = p.y + dy;
            if (
              x >= 0 &&
              y >= 0 &&
              x < plan.mapBounds.width &&
              y < plan.mapBounds.height
            )
              cells.add(`${x},${y}`);
            if (cells.size * 100 > PLACEMENT_LIMITS.debugBytes)
              throw Error("間隔表示の上限に達しました。");
          }
    for (const key of cells) {
      const [x, y] = key.split(",").map(Number);
      append(
        `<rect x="${x * scale}" y="${y * scale}" width="${scale}" height="${scale}" fill="#fbbf24" opacity="0.2"/>`,
      );
    }
  }
  const byRoom = new Map(plan.rooms.map((r) => [r.roomKey, r]));
  for (const r of plan.rooms) {
    for (const p of r.cells)
      append(
        `<rect x="${p.x * scale}" y="${p.y * scale}" width="${scale}" height="${scale}" fill="#dbeafe" stroke="#94a3b8" stroke-width="0.6"/>`,
      );
    if (options.bounds !== false)
      append(
        `<rect x="${r.bounds.x * scale}" y="${r.bounds.y * scale}" width="${r.bounds.w * scale}" height="${r.bounds.h * scale}" fill="none" stroke="#2563eb" stroke-dasharray="3 3"/>`,
      );
  }
  if (options.logicalEdges !== false)
    for (const edge of plan.connections) {
      const a = byRoom.get(edge.sourceRoomKey)!,
        b = byRoom.get(edge.targetRoomKey)!;
      append(
        `<line x1="${(a.x + a.bounds.w / 2) * scale}" y1="${(a.y + a.bounds.h / 2) * scale}" x2="${(b.x + b.bounds.w / 2) * scale}" y2="${(b.y + b.bounds.h / 2) * scale}" stroke="${edge.type === "secret" ? "#be185d" : "#64748b"}" stroke-width="1.5" stroke-dasharray="5 4"><title>${escape(edge.edgeKey)}</title></line>`,
      );
    }
  for (const r of plan.rooms) {
    if (options.connectors !== false)
      for (const c of r.connectors) {
        const v = directionVector(c.direction),
          color = c.availability === "free" ? "#059669" : "#dc2626";
        append(
          `<circle cx="${c.boundary.x * scale}" cy="${c.boundary.y * scale}" r="2.5" fill="${color}"/><path d="M ${c.boundary.x * scale} ${c.boundary.y * scale} l ${v.x * 8} ${v.y * 8}" stroke="${color}" stroke-width="2"><title>${escape(`${c.id}: ${c.availability}`)}</title></path>`,
        );
      }
    if (options.labels !== false) {
      append(
        `<text x="${r.x * scale}" y="${r.y * scale - 5}" font-size="10" paint-order="stroke" stroke="#fff" stroke-width="3" fill="#0f172a">${escape(r.roomKey)}</text>`,
      );
    }
  }
  append("</svg>");
  if (options.labels !== false) {
    const short = (s: string, n: number) =>
      Array.from(s).length > n ? Array.from(s).slice(0, n).join("") + "…" : s;
    append(
      `<g transform="translate(${mapWidth + pad * 2} ${header + 12})"><text font-size="13">部屋一覧 / 緑：空き外側セル / 赤：閉塞・境界外</text>`,
    );
    for (const [i, r] of plan.rooms.entries()) {
      const name =
        r.roomThemeId === null
          ? "未設定"
          : (context.catalogs.roomThemes.get(r.roomThemeId)?.name ??
            r.roomThemeId);
      append(
        `<g transform="translate(0 ${24 + i * 58})"><text font-size="12">${escape(`${r.roomKey} / ${r.rotation}° / (${r.x}, ${r.y})`)}</text><text y="16" font-size="12"><title>${escape(name)}</title>${escape(short(name, 28))}</text><text y="31" font-size="11" fill="#475569"><title>${escape(r.pieceId)}</title>${escape(short(r.pieceId, 46))}</text></g>`,
      );
    }
    append("</g>");
  }
  append("</svg>");
  const text = parts.join("");
  if (new TextEncoder().encode(text).length > PLACEMENT_LIMITS.debugBytes)
    throw Error("デバッグSVGは2 MiBまでです。");
  return text;
}
