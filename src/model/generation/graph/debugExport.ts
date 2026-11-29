import type { GenerationContext } from "../context";
import type { DungeonGraphPlan } from "./types";
import { GRAPH_LIMITS } from "./types";
function bounded(text: string) {
  if (new TextEncoder().encode(text).length > GRAPH_LIMITS.debugBytes)
    throw new Error("グラフのデバッグ出力は2 MiBまでです。");
  return text;
}
const escape = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
function title(context: GenerationContext, id: string | null) {
  return id === null
    ? "未設定"
    : (context.catalogs.roomThemes.get(id)?.name ?? id);
}
/** GM/developer output only. No Graphviz runtime dependency or map coordinates. */
export function exportDungeonGraphDot(
  context: GenerationContext,
  plan: DungeonGraphPlan,
): string {
  const lines = [
    "graph Dungeon {",
    '  graph [label="GM debug: logical graph (not a map)"];',
    "  node [shape=box];",
  ];
  for (const v of plan.vertices)
    lines.push(
      `  ${JSON.stringify(v.roomKey)} [label=${JSON.stringify(`${v.roomKey}\n${title(context, v.roomThemeId)}\ndegree ${v.degree}; pieces ${v.eligiblePieceCandidates.length}`)}];`,
    );
  for (const e of plan.edges)
    lines.push(
      `  ${JSON.stringify(e.sourceRoomKey)} -- ${JSON.stringify(e.targetRoomKey)} [style=${e.type === "secret" ? "dashed" : "solid"}, penwidth=${e.satisfiedAdjacencyRuleIds.length ? 3 : 1}, label=${JSON.stringify(`${e.type}${e.satisfiedAdjacencyRuleIds.length ? " / required" : ""}`)}];`,
    );
  lines.push("}");
  return bounded(lines.join("\n"));
}
export function renderDungeonGraphSvg(
  context: GenerationContext,
  plan: DungeonGraphPlan,
): string {
  const n = plan.vertices.length,
    size = 1000,
    radius = 390,
    points = new Map(
      plan.vertices.map((v, i) => [
        v.roomKey,
        {
          x: 500 + radius * Math.cos(-Math.PI / 2 + (i * 2 * Math.PI) / n),
          y: 520 + radius * Math.sin(-Math.PI / 2 + (i * 2 * Math.PI) / n),
        },
      ]),
    );
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} 1040" role="img" aria-label="GM用論理グラフ"><rect width="1000" height="1040" fill="#f8fafc"/><text x="24" y="30" font-size="20">GM用：論理グラフ（実際の配置座標ではありません）</text><text x="24" y="56" font-size="14">rooms ${n} / edges ${plan.statistics.edgeCount} / cycles ${plan.statistics.independentCycleCount} / normal components ${plan.statistics.normalConnectedComponentCount}</text><text x="24" y="80" font-size="13">実線：通常接続 / 破線：秘密接続 / 太線：必須隣接 / d：次数 / p：Piece候補数</text>`,
  ];
  for (const e of plan.edges) {
    const a = points.get(e.sourceRoomKey)!,
      b = points.get(e.targetRoomKey)!;
    parts.push(
      `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${e.type === "secret" ? "#be185d" : "#475569"}" stroke-width="${e.satisfiedAdjacencyRuleIds.length ? 4 : 1.5}"${e.type === "secret" ? ' stroke-dasharray="8 6"' : ""}><title>${escape(`${e.key}: ${e.type} / ${e.satisfiedAdjacencyRuleIds.join(", ")}`)}</title></line>`,
    );
  }
  for (const v of plan.vertices) {
    const p = points.get(v.roomKey)!;
    parts.push(
      `<g><circle cx="${p.x}" cy="${p.y}" r="30" fill="#eff6ff" stroke="#2563eb"/><text x="${p.x}" y="${p.y - 5}" text-anchor="middle" font-size="11">${escape(v.roomKey)}</text><text x="${p.x}" y="${p.y + 10}" text-anchor="middle" font-size="10">d:${v.degree} p:${v.eligiblePieceCandidates.length}</text><text x="${p.x}" y="${p.y + 46}" text-anchor="middle" font-size="12">${escape(title(context, v.roomThemeId))}</text></g>`,
    );
  }
  parts.push("</svg>");
  return bounded(parts.join(""));
}
