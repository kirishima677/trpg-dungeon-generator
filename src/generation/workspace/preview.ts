import type { GeneratedDungeonCandidate } from "../../application/generation/generationService";
import { buildPublishDocument } from "../../publishing/publishDocumentBuilder";
import { buildPublishMapGeometry } from "../../publishing/publishMapGeometry";
import { renderPublishSvg } from "../../publishing/PublishMapRenderer";
import { defaultPublishProfile } from "../../publishing/publishProfile";
import { buildFactionOverlay } from "../../factions/factionOverlay";
import { getWorldConnectors } from "../../utils/geometry";
import { GRID_SIZE } from "../../editor/grid";
export const LAYER_LABELS = {
  grid: "グリッド",
  rooms: "部屋",
  ports: "接続口",
  normal: "通常接続",
  secret: "秘密接続",
  numbers: "部屋番号",
  themes: "Room Theme",
  factions: "勢力支配",
  headquarters: "本拠地",
  frontiers: "勢力境界",
  encounters: "遭遇・Entity概要",
  objectives: "目的・重要地点",
  clues: "手掛かり",
} as const;
export type PreviewLayers = Record<keyof typeof LAYER_LABELS, boolean>;
export const defaultPreviewLayers = (): PreviewLayers => ({
  grid: true,
  rooms: true,
  ports: false,
  normal: true,
  secret: true,
  numbers: true,
  themes: false,
  factions: false,
  headquarters: false,
  frontiers: false,
  encounters: false,
  objectives: false,
  clues: false,
});
export interface PreviewRoom {
  id: string;
  label: string;
  cells: { x: number; y: number }[];
  center: { x: number; y: number };
  markers: string[];
  search: string;
  filterTags: string[];
}
export interface PreviewModel {
  audience: "gm" | "player";
  svg: string;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  rooms: PreviewRoom[];
  ports: { x: number; y: number }[];
  frontiers: {
    from: { x: number; y: number };
    to: { x: number; y: number };
    label: string;
  }[];
  markdown: string;
}
/** Player data is an independent allowlisted display model, not a hidden GM tree. */
export function buildGenerationPreview(
  candidate: GeneratedDungeonCandidate,
  audience: "gm" | "player",
  layers: PreviewLayers,
): PreviewModel {
  const gm = audience === "gm",
    source = candidate.document,
    document = buildPublishDocument(source, audience);
  if (!gm)
    for (const room of document.rooms) room.label = { number: "", name: "" };
  if (gm)
    document.connections = document.connections.filter((c) =>
      c.type === "secret" ? layers.secret : layers.normal,
    );
  const geometry = buildPublishMapGeometry(document),
    profile = {
      ...defaultPublishProfile(audience),
      showGrid: layers.grid,
      showRoomNumbers: gm && layers.numbers,
      showRoomNames: gm && layers.themes,
      showFactions: gm && layers.factions,
    };
  const rendered = renderPublishSvg(
    geometry,
    profile,
    gm && layers.factions ? buildFactionOverlay(source) : undefined,
    {
      rooms: layers.rooms,
      corridors: gm ? layers.normal || layers.secret : true,
    },
  );
  const keys = gm
    ? new Map(
        Object.entries(candidate.idMapping.rooms).map(([key, id]) => [id, key]),
      )
    : new Map<string, string>();
  const rooms = geometry.rooms.map(({ room, cells }, i): PreviewRoom => {
    const key = keys.get(source.rooms[i].id),
      guide = gm
        ? candidate.plan.plans.scenario.roomGuides.find(
            (r) => r.roomKey === key,
          )
        : undefined;
    const center = cells.reduce(
      (p, c) => ({ x: p.x + c.x + 0.5, y: p.y + c.y + 0.5 }),
      { x: 0, y: 0 },
    );
    center.x /= cells.length;
    center.y /= cells.length;
    const markers: string[] = [],
      filterTags: string[] = [];
    if (gm) {
      const faction = candidate.plan.plans.faction,
        encounters = source.encounters.filter(
          (e) => e.roomId === source.rooms[i].id,
        ),
        entities = source.entities.filter(
          (e) => e.roomId === source.rooms[i].id,
        );
      const hq = faction.factions.some((f) => f.headquartersRoomKey === key);
      if (hq) {
        filterTags.push("headquarters");
        if (layers.headquarters) markers.push("本拠地");
      }
      if (encounters.length) {
        filterTags.push("encounter");
      }
      if (entities.length) filterTags.push("entity");
      if (layers.encounters && (encounters.length || entities.length))
        markers.push(`遭遇${encounters.length} / Entity${entities.length}群`);
      if (guide?.objectiveKeys.length) {
        filterTags.push("objective");
        if (layers.objectives) markers.push("目的");
      }
      if (
        candidate.plan.plans.scenario.keyLocations.some(
          (l) => l.roomKey === key,
        )
      ) {
        filterTags.push("key");
        if (layers.objectives) markers.push("重要地点");
      }
      if (guide?.clueKeys.length) {
        filterTags.push("clue");
        if (layers.clues) markers.push("手掛かり");
      }
      if (guide?.secretConnectionKeys.length) filterTags.push("secret");
    }
    const label = gm
      ? `${document.rooms[i].label.number} ${document.rooms[i].label.name}`.trim()
      : `部屋 ${i + 1}`;
    return {
      id: room.id,
      label,
      cells,
      center,
      markers,
      filterTags,
      search: gm
        ? `${label} ${source.rooms[i].roomTheme?.themeSnapshot.name ?? ""}`
        : label,
    };
  });
  const roomForKey = (key: string) =>
    rooms[
      source.rooms.findIndex((r) => r.id === candidate.idMapping.rooms[key])
    ];
  return {
    audience,
    svg: rendered.svg,
    bounds: rendered.bounds,
    rooms,
    ports:
      gm && layers.ports
        ? source.rooms.flatMap((r) =>
            getWorldConnectors(r).map((p) => ({
              x: p.worldPosition.x + 0.5,
              y: p.worldPosition.y + 0.5,
            })),
          )
        : [],
    frontiers:
      gm && layers.frontiers
        ? candidate.plan.plans.faction.frontiers.flatMap((f) => {
            const a = roomForKey(f.sourceRoomKey),
              b = roomForKey(f.targetRoomKey);
            return a && b
              ? [
                  {
                    from: a.center,
                    to: b.center,
                    label: `${f.kind} / ${f.relation ?? "関係不明"}`,
                  },
                ]
              : [];
          })
        : [],
    markdown: gm
      ? candidate.scenarioDocuments.gmMarkdown
      : candidate.scenarioDocuments.playerMarkdown,
  };
}
export function roomSelectionPath(room: PreviewRoom) {
  return room.cells
    .map(
      (c) =>
        `M ${c.x * GRID_SIZE} ${c.y * GRID_SIZE} h ${GRID_SIZE} v ${GRID_SIZE} h -${GRID_SIZE} Z`,
    )
    .join(" ");
}
