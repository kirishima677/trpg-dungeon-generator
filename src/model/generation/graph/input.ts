import type { GenerationContext } from "../context";
import type {
  RoomCompositionPlan,
  PlannedPieceCandidate,
} from "../composition/types";
import { CompositionRun, CompositionStop } from "../composition/runtime";
import { buildCompositionCandidates } from "../composition/candidates";
import { validatePlanUsingCandidates } from "../composition/validation";
import { canonicalSerialize, compareIds, deepFreeze } from "../canonical";
import { sha256 } from "../../random";
import { GraphRun, GraphStop } from "./runtime";
export function normalizePieceOrder(pieces: PlannedPieceCandidate[]) {
  for (const p of pieces) {
    for (const v of p.variants)
      v.connectors.sort((a, b) => compareIds(a.id, b.id));
    p.variants.sort((a, b) => a.rotation - b.rotation);
  }
  pieces.sort((a, b) => compareIds(a.pieceId, b.pieceId));
}
export function normalizeCompositionOrder(value: unknown): RoomCompositionPlan {
  const c = JSON.parse(canonicalSerialize(value)) as RoomCompositionPlan;
  c.rooms.sort((a, b) => compareIds(a.key, b.key));
  for (const r of c.rooms) {
    normalizePieceOrder(r.pieceCandidates);
    r.capabilities.supportedRotations.sort((a, b) => a - b);
    if (r.reason.type === "required-adjacency")
      r.reason.ruleIds.sort(compareIds);
  }
  for (const r of c.adjacencyRequirements) {
    r.sourceRoomKeys.sort(compareIds);
    r.targetRoomKeys.sort(compareIds);
  }
  c.adjacencyRequirements.sort((a, b) => compareIds(a.ruleId, b.ruleId));
  c.statistics.roomThemeCounts.sort((a, b) =>
    a.roomThemeId === b.roomThemeId
      ? 0
      : a.roomThemeId === null
        ? 1
        : b.roomThemeId === null
          ? -1
          : compareIds(a.roomThemeId, b.roomThemeId),
  );
  c.topologyFeasibility.roomDegrees.sort((a, b) =>
    compareIds(a.roomKey, b.roomKey),
  );
  return c;
}
export async function prepareGraphInput(
  context: GenerationContext,
  value: unknown,
  run: GraphRun,
): Promise<{ composition: RoomCompositionPlan; identity: string }> {
  let composition: RoomCompositionPlan;
  try {
    composition = normalizeCompositionOrder(value);
  } catch (e) {
    throw new GraphStop("invalid-input", {
      code: "GRAPH_INVALID_COMPOSITION",
      message: e instanceof Error ? e.message : "部屋構成の形式が不正です。",
    });
  }
  const cr = new CompositionRun(context, {
    budget: run.compositionBudget,
    signal: run.options.signal,
  });
  try {
    const base = buildCompositionCandidates(context, cr),
      issue = validatePlanUsingCandidates(context, composition, cr, base);
    if (issue)
      throw new GraphStop("invalid-input", {
        code: "GRAPH_INVALID_COMPOSITION",
        message: issue.message,
        context: issue.context,
      });
  } catch (e) {
    if (e instanceof CompositionStop)
      throw new GraphStop(e.status, {
        code:
          e.status === "cancelled"
            ? "GRAPH_CANCELLED"
            : "GRAPH_WORK_BUDGET_EXCEEDED",
        message: e.message,
      });
    throw e;
  } finally {
    run.metrics.compositionValidationUnits += cr.metrics.workUnits;
  }
  const text = canonicalSerialize(composition);
  run.tick(1 + Math.ceil(text.length / 1024));
  const hash = await sha256(new TextEncoder().encode(text));
  run.tick();
  return {
    composition: deepFreeze(composition),
    identity: Array.from(hash, (v) => v.toString(16).padStart(2, "0")).join(""),
  };
}
