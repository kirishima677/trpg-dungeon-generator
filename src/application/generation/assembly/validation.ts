import type { DungeonDocument } from "../../../model/types";
import { assertDungeonDocument } from "../../../model/dungeonValidation";
import type { GenerationContext } from "../../../model/generation/context";
import type { IntegratedDungeonPlan } from "../../../model/generation/integrated";
import {
  canonicalSerialize,
  compareIds,
} from "../../../model/generation/canonical";
import { createOccupancyGrid } from "../../../editor/connectors/routing/occupancyGrid";
import { resolveFixedConnectionRoute } from "../../../editor/connectors/routing/connectionRouter";
import { prepareConnectionScene } from "../../../editor/connectors/corridor/connectionScene";
import { getWorldCells } from "../../../utils/geometry";
import { assembleDocumentDraft } from "./document";
import { assertGeneratedIdMapping } from "./idMapping";
import type { GeneratedIdMapping } from "./types";
import { IntegratedStop } from "../../../model/generation/integrated/runtime";
export function compareDocumentWithPlan(
  context: GenerationContext,
  document: DungeonDocument,
  plan: IntegratedDungeonPlan,
  mapping: GeneratedIdMapping,
  tick: (units?: number) => void = () => {},
): { equal: boolean; diagnostics: string[] } {
  try {
    assertGeneratedIdMapping(context, plan, mapping);
    tick(
      1 +
        document.rooms.length * document.connections.length * 2 +
        plan.plans.routing.network.cells.length * 4,
    );
    const normalized = assertDungeonDocument(document),
      expected = assertDungeonDocument(
        assembleDocumentDraft(
          context,
          plan,
          mapping,
          document.name,
          document.createdAt,
          tick,
        ).document,
      );
    expected.updatedAt = normalized.updatedAt;
    if (canonicalSerialize(normalized) !== canonicalSerialize(expected))
      return {
        equal: false,
        diagnostics: [
          "Documentの参照・Snapshot・状態・Origin・公開範囲・MarkdownがPlanと一致しません。",
        ],
      };
    const cells = (values: { x: number; y: number }[]) =>
      canonicalSerialize([...values].sort((a, b) => a.y - b.y || a.x - b.x));
    for (const room of plan.plans.placement.rooms)
      if (
        cells(
          getWorldCells(
            normalized.rooms.find((r) => r.id === mapping.rooms[room.roomKey])!,
          ),
        ) !== cells(room.cells)
      )
        return {
          equal: false,
          diagnostics: ["部屋の実占有セルが一致しません。"],
        };
    const grid = createOccupancyGrid(normalized.rooms),
      results = new Map();
    for (const c of normalized.connections) {
      const r = resolveFixedConnectionRoute(c, normalized.rooms, grid);
      if (!r)
        return {
          equal: false,
          diagnostics: [
            "確定通路が現在の部屋・Connector・障害物と一致しません。",
          ],
        };
      results.set(c.id, r);
    }
    const scene = prepareConnectionScene(
      normalized.connections,
      normalized.rooms,
      results,
      grid,
    );
    const sort = (
      a: { x: number; y: number; type: string; sourceConnectionIds: string[] },
      b: typeof a,
    ) =>
      a.y - b.y ||
      a.x - b.x ||
      compareIds(a.type, b.type) ||
      compareIds(a.sourceConnectionIds[0], b.sourceConnectionIds[0]);
    const network = plan.plans.routing.network.cells
      .map(({ layer: _layer, ...c }) => ({
        ...c,
        sourceConnectionIds: c.sourceConnectionIds
          .map((id) => mapping.connections[id])
          .sort(compareIds),
      }))
      .sort(sort);
    if (canonicalSerialize(scene.network.cells) !== canonicalSerialize(network))
      return {
        equal: false,
        diagnostics: [
          "通路セル・方向マスク・合流・秘密レイヤーが一致しません。",
        ],
      };
    if (scene.drawings.some((d) => d.corridor?.status !== "success"))
      return {
        equal: false,
        diagnostics: ["既存Renderer用の通路Geometryが不正です。"],
      };
    return { equal: true, diagnostics: [] };
  } catch (e) {
    if (e instanceof IntegratedStop) throw e;
    return {
      equal: false,
      diagnostics: [
        e instanceof Error ? e.message : "Document変換の整合性が不正です。",
      ],
    };
  }
}
