import type { GenerationContext } from "../context";
import { isGenerationContext } from "../context";
import type { RoomCompositionPlan } from "../composition/types";
import type { DungeonGraphPlan } from "../graph/types";
import { isGenerationWorkBudget } from "../workBudget";
import { record } from "../profile";
import { deepFreeze } from "../canonical";
import { weightedPick, shuffle, RandomError } from "../../random";
import type { RandomSource } from "../../random";
import { preparePlacementModel, variantKey } from "./model";
import { PlacementRun, PlacementStop, placementIssue } from "./runtime";
import type {
  RoomPlacementOptions,
  RoomPlacementResult,
  ReferenceConnectorAssignment,
} from "./types";
import { ROOM_PLACEMENT_VERSION, PLACEMENT_LIMITS } from "./types";
import { PlacementState } from "./state";
import {
  placementRoomOrder,
  placementCoordinateCandidates,
} from "./candidates";
import { isPhysicalEvaluation } from "./connectors";
import type { PhysicalEvaluation } from "./connectors";
import { findConnectorAssignment } from "./assignment";
import { finalizePlacement } from "./plan";
import { validatePlacementUsingModel } from "./validation";
export const placementStreamPath = (
  graphIdentity: string,
  compositionAttempt: number,
  graphAttempt: number,
  placementAttempt: number,
  stage: string,
  node?: number,
  roomKey?: string,
  pieceId?: string,
  rotation?: number,
) => [
  "room-placement",
  ROOM_PLACEMENT_VERSION,
  graphIdentity,
  `composition-attempt-${compositionAttempt}`,
  `graph-attempt-${graphAttempt}`,
  `placement-attempt-${placementAttempt}`,
  stage,
  ...(node === undefined ? [] : [`node-${node}`]),
  ...(roomKey === undefined ? [] : [roomKey]),
  ...(pieceId === undefined ? [] : [pieceId]),
  ...(rotation === undefined ? [] : [`rotation-${rotation}`]),
];
export async function generateRoomPlacement(
  context: GenerationContext,
  composition: RoomCompositionPlan,
  graph: DungeonGraphPlan,
  options: RoomPlacementOptions = {},
): Promise<RoomPlacementResult> {
  const run = new PlacementRun(context, options);
  try {
    if (!isGenerationContext(context))
      throw new PlacementStop(
        "invalid-input",
        placementIssue(
          "PLACEMENT_INVALID_CONTEXT",
          "構築済みGeneration Contextが必要です。",
        ),
      );
    const raw = record(options, ["attemptIndex", "budget", "signal"]),
      start = raw.attemptIndex ?? 0;
    if (
      !Number.isSafeInteger(start) ||
      (start as number) < 0 ||
      (raw.budget !== undefined && !isGenerationWorkBudget(raw.budget)) ||
      (raw.signal !== undefined &&
        (!raw.signal ||
          typeof (raw.signal as { aborted: unknown }).aborted !== "boolean"))
    )
      throw new PlacementStop(
        "invalid-input",
        placementIssue(
          "PLACEMENT_INVALID_OPTIONS",
          "試行番号・共有予算・中断指定が不正です。",
        ),
      );
    run.tick();
    const model = await preparePlacementModel(context, composition, graph, run);
    for (
      let retry = 0;
      retry < PLACEMENT_LIMITS.restarts &&
      retry <= Number.MAX_SAFE_INTEGER - (start as number);
      retry++
    ) {
      run.tick();
      run.metrics.attempts++;
      const attempt = (start as number) + retry,
        state = new PlacementState(model, run);
      let nodeNumber = 0,
        solution: PhysicalEvaluation | undefined,
        witness: ReferenceConnectorAssignment[] | undefined;
      const stream = async (
        stage: string,
        node?: number,
        roomKey?: string,
        pieceId?: string,
        rotation?: number,
      ) =>
        run.random(
          await context.randomStreams.create(
            placementStreamPath(
              model.graphIdentity,
              model.composition.execution.attemptIndex,
              model.graph.execution.graphAttemptIndex,
              attempt,
              stage,
              node,
              roomKey,
              pieceId,
              rotation,
            ),
          ),
        );
      const search = async (): Promise<boolean> => {
        await Promise.resolve();
        run.tick();
        run.metrics.searchNodes++;
        const node = nodeNumber++;
        if (state.placements.size === model.rooms.length) {
          const physical = state.complete();
          if (!isPhysicalEvaluation(physical)) {
            run.metrics.prunedBranches++;
            run.report(physical);
            return false;
          }
          const assignment = findConnectorAssignment(physical.connections, run);
          if (!assignment) {
            run.metrics.prunedBranches++;
            run.report(
              placementIssue(
                "PLACEMENT_CONNECTOR_ASSIGNMENT_INFEASIBLE",
                "完成配置の全体Connectorペア割り当てが成立しません。",
              ),
            );
            return false;
          }
          solution = physical;
          witness = assignment;
          return true;
        }
        const rooms = placementRoomOrder(state).slice(
          0,
          PLACEMENT_LIMITS.roomOrderWidth,
        );
        for (const room of rooms) {
          run.tick();
          const pending = room.pieces.map((value) => ({
            value,
            weight: value.weight,
          }));
          let pieceRng: RandomSource | undefined;
          while (pending.length) {
            run.tick(3 * pending.length);
            if (pending.length > 1 && !pieceRng)
              pieceRng = await stream(
                "piece-selection",
                node,
                room.vertex.roomKey,
              );
            const piece =
              pending.length === 1
                ? pending[0].value
                : weightedPick(pieceRng!, pending);
            pending.splice(
              pending.findIndex((p) => p.value === piece),
              1,
            );
            run.metrics.pieceEvaluations++;
            const rotations =
              piece.variants.length === 1
                ? piece.variants
                : shuffle(
                    await stream(
                      "rotation-selection",
                      node,
                      room.vertex.roomKey,
                      piece.pieceId,
                    ),
                    piece.variants,
                  );
            for (const v of rotations) {
              run.tick();
              run.metrics.rotationEvaluations++;
              const variant = model.variants.get(
                  variantKey(piece.pieceId, v.rotation),
                )!,
                coordinates = placementCoordinateCandidates(
                  state,
                  room,
                  variant,
                  await stream(
                    "coordinate-selection",
                    node,
                    room.vertex.roomKey,
                    piece.pieceId,
                    v.rotation,
                  ),
                );
              for (const p of coordinates) {
                run.candidate();
                const issue = state.tryPlace(
                  room.vertex.roomKey,
                  variant,
                  p.x,
                  p.y,
                );
                if (issue) {
                  run.metrics.prunedBranches++;
                  run.report({
                    ...issue,
                    context: {
                      roomKey: room.vertex.roomKey,
                      pieceId: piece.pieceId,
                      rotation: v.rotation,
                      x: p.x,
                      y: p.y,
                      ...issue.context,
                    },
                  });
                  continue;
                }
                if (await search()) return true;
                run.backtrack();
                state.undo(room.vertex.roomKey);
              }
            }
          }
        }
        return false;
      };
      if (await search()) {
        const plan = finalizePlacement(
            model,
            solution!,
            witness!,
            attempt,
            run,
          ),
          issue = validatePlacementUsingModel(model, plan, run, true);
        if (issue) throw new PlacementStop("invalid-input", issue);
        run.report(
          placementIssue(
            "PLACEMENT_GENERATED",
            "全室の物理配置とConnector割り当て可能性を検証しました。実際の通路生成は後続工程で評価します。",
          ),
          "info",
        );
        return deepFreeze({
          status: "success",
          plan,
          diagnostics: run.diagnostics,
          metrics: run.metrics,
        });
      }
    }
    throw new PlacementStop(
      "search-exhausted",
      placementIssue(
        "PLACEMENT_SEARCH_EXHAUSTED",
        "有限の配置候補と再開始回数内で有効な配置を発見できませんでした。",
        { scope: "graph", retryRecommendation: "retry-placement" },
      ),
    );
  } catch (e) {
    const stop =
      e instanceof PlacementStop
        ? e
        : new PlacementStop(
            e instanceof RandomError && e.code === "RANDOM_RETRY_LIMIT_EXCEEDED"
              ? "search-exhausted"
              : "invalid-input",
            placementIssue(
              e instanceof RandomError
                ? `PLACEMENT_${e.code}`
                : "PLACEMENT_INVALID_INPUT",
              e instanceof Error ? e.message : "配置入力が不正です。",
            ),
          );
    run.report(
      stop.issue,
      "error",
      true,
      stop.status === "proven-impossible"
        ? "PROVEN_IMPOSSIBLE"
        : stop.status === "invalid-input"
          ? "INVALID"
          : "NOT_EVALUATED",
    );
    return deepFreeze({
      status: stop.status,
      diagnostics: run.diagnostics,
      metrics: run.metrics,
    });
  }
}
