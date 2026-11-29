import type { GenerationContext } from "../context";
import type { RoomPlacementPlan } from "../placement/types";
import { renderRoomPlacementSvg } from "../placement/debugExport";
import type { PlacementSvgOptions } from "../placement/debugExport";
import { corridorWalls } from "../../../editor/connectors/corridor/corridorShape";
import { directionVector } from "../../../utils/geometry";
import type { CorridorPlan } from "./types";
import { ROUTING_LIMITS } from "./types";
import { portKey } from "./model";
export interface CorridorSvgOptions extends PlacementSvgOptions {
  normal?: boolean;
  secret?: boolean;
  junctions?: boolean;
  physicalAdjacency?: boolean;
}
const escape = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
/** GM-only overlay on the existing Placement SVG; never used by Player publishing. */
export function renderCorridorDebugSvg(
  context: GenerationContext,
  placement: RoomPlacementPlan,
  plan: CorridorPlan,
  options: CorridorSvgOptions = {},
): string {
  const bounds = { ...placement.occupiedBounds };
  for (const c of plan.network.cells) {
    const right = Math.max(bounds.x + bounds.w, c.x + 1),
      bottom = Math.max(bounds.y + bounds.h, c.y + 1);
    bounds.x = Math.min(bounds.x, c.x);
    bounds.y = Math.min(bounds.y, c.y);
    bounds.w = right - bounds.x;
    bounds.h = bottom - bounds.y;
  }
  let base = renderRoomPlacementSvg(
    context,
    { ...placement, occupiedBounds: bounds },
    {
      ...options,
      connectors: false,
      logicalEdges: options.logicalEdges ?? false,
    },
  );
  base = base
    .replace(
      "GM用：部屋配置 / 論理線は通路未生成",
      "GM用：生成済み通路 / 灰・紫の破線は論理要求",
    )
    .replace(
      "青：床 / 黄：間隔 / 灰・紫の破線：通常・秘密の論理辺 / 青枠：外接矩形",
      "青：通常通路 / 黄：door / 紫：秘密通路 / 太丸：使用Connector / 細丸：未使用",
    );
  base = base.replace(
    "部屋一覧 / 緑：空き外側セル / 赤：閉塞・境界外",
    "部屋一覧 / 太丸：使用端点 / 細丸：未使用端点",
  );
  const scale = 24,
    parts: string[] = [];
  let chars = base.length;
  const append = (s: string) => {
    chars += s.length;
    if (chars > ROUTING_LIMITS.debugBytes)
      throw Error("通路デバッグSVGの容量上限です。");
    parts.push(s);
  };
  for (const cell of plan.network.cells) {
    if (
      cell.layer === "secret"
        ? options.secret === false
        : options.normal === false
    )
      continue;
    const fill =
        cell.layer === "secret"
          ? "#f5d0fe"
          : cell.type === "door"
            ? "#fef3c7"
            : "#bfdbfe",
      stroke = cell.layer === "secret" ? "#a21caf" : "#334155";
    append(
      `<g><title>${escape(`${cell.type} (${cell.x},${cell.y}) mask=${cell.connections}\n${cell.sourceConnectionIds.join("\n")}`)}</title><rect x="${cell.x * scale}" y="${cell.y * scale}" width="${scale}" height="${scale}" fill="${fill}" stroke="#94a3b8" stroke-width="0.5"/>`,
    );
    for (const w of corridorWalls(cell))
      append(
        `<line x1="${w.x1 * scale}" y1="${w.y1 * scale}" x2="${w.x2 * scale}" y2="${w.y2 * scale}" stroke="${stroke}" stroke-width="2"/>`,
      );
    if (options.junctions !== false && cell.sourceConnectionIds.length > 1)
      append(
        `<circle cx="${(cell.x + 0.5) * scale}" cy="${(cell.y + 0.5) * scale}" r="2" fill="#1d4ed8"/>`,
      );
    append("</g>");
  }
  const nested = base.indexOf("<svg x="),
    insertion = base.indexOf("/>", base.indexOf("<rect", nested)) + 2;
  const floors = parts.join("");
  base = base.slice(0, insertion) + floors + base.slice(insertion);
  parts.length = 0;
  const used = new Map<string, string>();
  for (const r of plan.connections) {
    if (r.type === "secret" && options.secret === false) continue;
    for (const [room, id] of [
      [r.sourceRoomKey, r.sourceConnectorId],
      [r.targetRoomKey, r.targetConnectorId],
    ])
      used.set(portKey(room, id), r.type);
  }
  if (options.connectors !== false)
    for (const r of placement.rooms)
      for (const c of r.connectors) {
        const type = used.get(portKey(r.roomKey, c.id)),
          v = directionVector(c.direction),
          color = type === "secret" ? "#a21caf" : type ? "#047857" : "#94a3b8";
        append(
          `<g><title>${escape(`${r.roomKey}/${c.id}: ${type ?? "unused"}`)}</title><circle cx="${c.boundary.x * scale}" cy="${c.boundary.y * scale}" r="${type ? 3.5 : 1.8}" fill="${color}"/><path d="M ${c.boundary.x * scale} ${c.boundary.y * scale} l ${v.x * 7} ${v.y * 7}" stroke="${color}" stroke-width="1.5"/></g>`,
        );
      }
  const byRoom = new Map(placement.rooms.map((r) => [r.roomKey, r]));
  if (options.physicalAdjacency)
    for (const a of plan.physicalAdjacency) {
      if (
        a.logical ||
        (a.visibility === "secret-dependent" && options.secret === false)
      )
        continue;
      const from = byRoom.get(a.sourceRoomKey)!,
        to = byRoom.get(a.targetRoomKey)!;
      append(
        `<line x1="${(from.x + from.bounds.w / 2) * scale}" y1="${(from.y + from.bounds.h / 2) * scale}" x2="${(to.x + to.bounds.w / 2) * scale}" y2="${(to.y + to.bounds.h / 2) * scale}" stroke="#f97316" stroke-dasharray="2 5"><title>${escape("additional physical: " + a.sourceRoomKey + " / " + a.targetRoomKey)}</title></line>`,
      );
    }
  for (const r of plan.connections)
    if (
      r.geometry.kind === "direct" &&
      !(r.type === "secret" && options.secret === false)
    ) {
      const room = byRoom.get(r.sourceRoomKey)!,
        port = room.connectors.find((c) => c.id === r.sourceConnectorId)!;
      append(
        `<rect x="${port.boundary.x * scale - 3}" y="${port.boundary.y * scale - 3}" width="6" height="6" fill="${r.type === "secret" ? "#a21caf" : "#047857"}"><title>${escape(r.edgeKey + ": direct")}</title></rect>`,
      );
    }
  const overlay = parts.join(""),
    end = base.indexOf("</svg>");
  base = base.slice(0, end) + overlay + base.slice(end);
  parts.length = 0;
  // A bounded edge legend preserves keys and lengths without crowding the map.
  const view = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(base)!,
    width = Number(view[1]),
    height = Number(view[2]),
    shown = plan.connections.slice(0, 100),
    extra = 50 + Math.ceil(shown.length / 2) * 18;
  base = base
    .replace(
      `viewBox="0 0 ${width} ${height}"`,
      `viewBox="0 0 ${width} ${height + extra}"`,
    )
    .replace(
      `<rect width="${width}" height="${height}"`,
      `<rect width="${width}" height="${height + extra}"`,
    );
  append(
    `<g transform="translate(24 ${height + 12})"><text font-size="12">GM edge list (${shown.length}/${plan.connections.length}) / unique cells ${plan.statistics.uniqueCorridorCellCount} / normal connected ${plan.statistics.normalPhysicallyConnected}</text>`,
  );
  for (const [i, r] of shown.entries()) {
    const label = `${r.sourceRoomKey} → ${r.targetRoomKey} / ${r.type} / ${r.geometry.kind === "direct" ? 0 : r.geometry.cells.length} cells`;
    append(
      `<text x="${(i % 2) * Math.floor(width / 2)}" y="${24 + Math.floor(i / 2) * 18}" font-size="10"><title>${escape(r.edgeKey)}</title>${escape(label)}</text>`,
    );
  }
  append("</g>");
  base = base.slice(0, -6) + parts.join("") + "</svg>";
  if (new TextEncoder().encode(base).length > ROUTING_LIMITS.debugBytes)
    throw Error("通路デバッグSVGは2 MiBまでです。");
  return base;
}
