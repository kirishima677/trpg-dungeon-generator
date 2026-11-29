import type { GenerationContext } from "../context";
import { isGenerationContext } from "../context";
import { canonicalSerialize, compareIds } from "../canonical";
import type {
  RoomPlacementPlan,
  PlacementIssue,
  PlacementValidationResult,
} from "./types";
import {
  PLACEMENT_SCHEMA_VERSION,
  ROOM_PLACEMENT_VERSION,
  PLACEMENT_LIMITS,
} from "./types";
import { PlacementRun, PlacementStop, placementIssue } from "./runtime";
import type { PlacementModel } from "./model";
import {
  preparePlacementModel,
  placePreparedVariant,
  variantKey,
} from "./model";
import { PlacementOccupancyGrid } from "./occupancy";
import {
  FreeSpaceConnectivity,
  evaluatePhysicalConnectors,
  isPhysicalEvaluation,
} from "./connectors";
import { isReferenceAssignmentValid } from "./assignment";
import { finalizePlacement } from "./plan";
export function normalizePlacementOrder(value: unknown): RoomPlacementPlan {
  const p = JSON.parse(canonicalSerialize(value)) as RoomPlacementPlan;
  p.rooms.sort((a, b) => compareIds(a.roomKey, b.roomKey));
  for (const r of p.rooms) {
    r.cells.sort((a, b) => a.y - b.y || a.x - b.x);
    r.connectors.sort((a, b) => compareIds(a.id, b.id));
  }
  p.connections.sort((a, b) => compareIds(a.edgeKey, b.edgeKey));
  for (const e of p.connections)
    e.candidates.sort(
      (a, b) =>
        compareIds(a.sourceConnectorId, b.sourceConnectorId) ||
        compareIds(a.targetConnectorId, b.targetConnectorId),
    );
  p.referenceAssignment.sort((a, b) => compareIds(a.edgeKey, b.edgeKey));
  return p;
}
export function validatePlacementUsingModel(
  model: PlacementModel,
  value: unknown,
  run: PlacementRun,
  generated = false,
): PlacementIssue | undefined {
  try {
    let p: RoomPlacementPlan;
    try {
      p = normalizePlacementOrder(value);
    } catch (e) {
      if (generated)
        throw new PlacementStop(
          "budget-exceeded",
          placementIssue(
            "PLACEMENT_PLAN_SIZE_LIMIT",
            "配置PlanのJSON上限に達しました。",
          ),
        );
      throw e;
    }
    const text = canonicalSerialize(p);
    run.tick(1 + Math.ceil(text.length / 1024));
    if (new TextEncoder().encode(text).length > PLACEMENT_LIMITS.planBytes) {
      if (generated)
        throw new PlacementStop(
          "budget-exceeded",
          placementIssue(
            "PLACEMENT_PLAN_SIZE_LIMIT",
            "配置Planは20 MiBまでです。",
          ),
        );
      return placementIssue(
        "PLACEMENT_PLAN_INVALID",
        "配置Planは20 MiBまでです。",
      );
    }
    if (
      p.schemaVersion !== PLACEMENT_SCHEMA_VERSION ||
      p.placementVersion !== ROOM_PLACEMENT_VERSION
    )
      return placementIssue(
        "PLACEMENT_PLAN_INVALID",
        "未対応の配置Planバージョンです。",
      );
    if (
      p.graphIdentity !== model.graphIdentity ||
      p.compositionIdentity !== model.compositionIdentity
    )
      return placementIssue(
        "PLACEMENT_GRAPH_IDENTITY_MISMATCH",
        "上流Planの識別情報が一致しません。",
      );
    if (
      !Number.isSafeInteger(p.execution.placementAttemptIndex) ||
      p.execution.placementAttemptIndex < 0 ||
      p.rooms.length !== model.rooms.length ||
      p.rooms.some((r, i) => r.roomKey !== model.rooms[i].vertex.roomKey)
    )
      return placementIssue(
        "PLACEMENT_PLAN_INVALID",
        "試行番号または頂点集合が不正です。",
      );
    const grid = new PlacementOccupancyGrid(
        model.bounds,
        model.context.settings.placement.roomClearanceCells,
      ),
      placements = new Map<string, ReturnType<typeof placePreparedVariant>>();
    run.tick(1 + Math.ceil((model.bounds.width * model.bounds.height) / 1024));
    for (const r of p.rooms) {
      run.tick();
      const room = model.byRoom.get(r.roomKey)!,
        candidate = room.pieces.find((c) => c.pieceId === r.pieceId);
      if (
        !candidate ||
        !candidate.variants.some((v) => v.rotation === r.rotation) ||
        !Number.isSafeInteger(r.x) ||
        !Number.isSafeInteger(r.y)
      )
        return placementIssue(
          "PLACEMENT_PLAN_INVALID",
          "Piece・回転・座標が適格ではありません。",
          { roomKey: r.roomKey },
        );
      const variant = model.variants.get(variantKey(r.pieceId, r.rotation))!,
        rebuilt = placePreparedVariant(
          variant,
          r.roomKey,
          room.vertex.roomThemeId,
          r.x,
          r.y,
        );
      run.tick(rebuilt.cells.length + rebuilt.connectors.length);
      if (!grid.canPlace(rebuilt.cells, run.tick))
        return placementIssue(
          "PLACEMENT_PLAN_INVALID",
          "境界・衝突・部屋間隔に違反しています。",
          { roomKey: r.roomKey },
        );
      grid.occupy(r.roomKey, rebuilt.cells, run.tick);
      placements.set(r.roomKey, rebuilt);
    }
    if (
      grid.size >
      (model.context.settings.scale.maxTotalOccupiedRoomCells ?? Infinity)
    )
      return placementIssue(
        "PLACEMENT_OCCUPIED_CELL_LIMIT",
        "実床セル数が上限を超えています。",
      );
    const physical = evaluatePhysicalConnectors(
      model,
      placements,
      grid,
      run,
      new FreeSpaceConnectivity(grid),
    );
    if (!isPhysicalEvaluation(physical)) return physical;
    if (
      !isReferenceAssignmentValid(
        physical.connections,
        p.referenceAssignment,
        run.tick,
      )
    )
      return placementIssue(
        "PLACEMENT_CONNECTOR_ASSIGNMENT_INFEASIBLE",
        "参考割り当てが全辺を満たさないか、Connectorを重複使用しています。",
      );
    const expected = finalizePlacement(
      model,
      physical,
      p.referenceAssignment,
      p.execution.placementAttemptIndex,
      run,
    );
    if (canonicalSerialize(expected) !== text)
      return placementIssue(
        "PLACEMENT_PLAN_INVALID",
        "Geometry・Connector・候補・識別・統計・制約の再計算結果が一致しません。",
      );
  } catch (e) {
    if (e instanceof PlacementStop) throw e;
    return placementIssue(
      "PLACEMENT_PLAN_INVALID",
      e instanceof Error ? e.message : "配置Planの形式が不正です。",
    );
  }
}
export async function validateRoomPlacementPlan(
  context: GenerationContext,
  composition: unknown,
  graph: unknown,
  placement: unknown,
): Promise<PlacementValidationResult> {
  const run = new PlacementRun(context);
  try {
    if (!isGenerationContext(context))
      throw new PlacementStop(
        "invalid-input",
        placementIssue(
          "PLACEMENT_INVALID_CONTEXT",
          "構築済みGeneration Contextが必要です。",
        ),
      );
    const model = await preparePlacementModel(context, composition, graph, run),
      issue = validatePlacementUsingModel(model, placement, run);
    if (issue) run.report(issue, "error", true, "INVALID");
    return {
      valid: !issue,
      diagnostics: run.diagnostics,
      metrics: run.metrics,
    };
  } catch (e) {
    const stop =
      e instanceof PlacementStop
        ? e
        : new PlacementStop(
            "invalid-input",
            placementIssue(
              "PLACEMENT_PLAN_INVALID",
              e instanceof Error ? e.message : "入力が不正です。",
            ),
          );
    run.report(
      stop.issue,
      "error",
      true,
      stop.status === "invalid-input" ? "INVALID" : "NOT_EVALUATED",
    );
    return { valid: false, diagnostics: run.diagnostics, metrics: run.metrics };
  }
}
