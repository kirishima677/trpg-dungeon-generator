import type { GenerationContext } from "../context";
import { isGenerationContext } from "../context";
import type { RoomCompositionPlan } from "../composition/types";
import type { DungeonGraphPlan } from "../graph/types";
import type { RoomPlacementPlan } from "../placement/types";
import { isGenerationWorkBudget } from "../workBudget";
import { record } from "../profile";
import { deepFreeze, compareIds } from "../canonical";
import { RandomError } from "../../random";
import { RoutingRun, RoutingStop, routingIssue } from "./runtime";
import { prepareCorridorModel, pairKey } from "./model";
import { CorridorSearchState } from "./state";
import { corridorPathCandidates } from "./paths";
import { finalizeCorridors } from "./plan";
import { validateCorridorsUsingModel } from "./validation";
import { CORRIDOR_GENERATION_VERSION, ROUTING_LIMITS } from "./types";
import type {
  CorridorGenerationOptions,
  CorridorGenerationResult,
  CorridorPlan,
} from "./types";
export const routingStreamPath = (
  identity: string,
  compositionAttempt: number,
  graphAttempt: number,
  placementAttempt: number,
  routingAttempt: number,
  node: number,
  edgeKey: string,
  pair: string,
) => [
  "corridor-generation",
  CORRIDOR_GENERATION_VERSION,
  identity,
  `composition-attempt-${compositionAttempt}`,
  `graph-attempt-${graphAttempt}`,
  `placement-attempt-${placementAttempt}`,
  `routing-attempt-${routingAttempt}`,
  "path-tie-break",
  `node-${node}`,
  edgeKey,
  pair,
];
export async function generateCorridors(
  context: GenerationContext,
  composition: RoomCompositionPlan,
  graph: DungeonGraphPlan,
  placement: RoomPlacementPlan,
  options: CorridorGenerationOptions = {},
): Promise<CorridorGenerationResult> {
  const run = new RoutingRun(context, options);
  try {
    if (!isGenerationContext(context))
      throw new RoutingStop(
        "invalid-input",
        routingIssue(
          "ROUTING_INVALID_CONTEXT",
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
      throw new RoutingStop(
        "invalid-input",
        routingIssue(
          "ROUTING_INVALID_OPTIONS",
          "試行番号・共有予算・中断指定が不正です。",
        ),
      );
    run.tick();
    const model = await prepareCorridorModel(
        context,
        composition,
        graph,
        placement,
        run,
      ),
      minima = model.edges.map((e) =>
        e.candidates.reduce(
          (n, p) => Math.min(n, p.distanceLowerBound),
          Infinity,
        ),
      );
    run.tick(model.edges.reduce((n, e) => n + e.candidates.length, 0));
    const minimum = context.settings.routing.allowCorridorMerging
      ? minima.length
        ? Math.max(...minima)
        : 0
      : minima.reduce((a, b) => a + b, 0);
    if (
      minimum >
      (context.settings.routing.maxTotalCorridorCells ??
        ROUTING_LIMITS.networkCells)
    )
      throw new RoutingStop(
        "proven-impossible",
        routingIssue(
          "ROUTING_TOTAL_CORRIDOR_CELL_LIMIT",
          "全候補の安全な距離下限が総通路セル上限を超えています。",
          {
            scope: "placement",
            retryRecommendation: "change-generation-settings",
          },
        ),
      );
    const registeredBefore = new Set<string>(),
      lastPairs = new Map<string, string>();
    for (
      let retry = 0;
      retry < ROUTING_LIMITS.restarts &&
      retry <= Number.MAX_SAFE_INTEGER - (start as number);
      retry++
    ) {
      run.tick();
      run.metrics.attempts++;
      const attempt = (start as number) + retry,
        state = new CorridorSearchState(model, run);
      let nodeNumber = 0,
        solution: CorridorPlan | undefined;
      const search = async (): Promise<boolean> => {
        await Promise.resolve();
        run.tick();
        run.metrics.searchNodes++;
        const node = nodeNumber++;
        if (state.routes.size === model.edges.length) {
          const plan = finalizeCorridors(state, attempt);
          if ("code" in plan) {
            run.report(plan);
            run.metrics.prunedBranches++;
            return false;
          }
          solution = plan;
          return true;
        }
        const rows = state
          .remainingChoices()
          .slice(0, ROUTING_LIMITS.edgeOrderWidth);
        if (!rows.length) {
          run.metrics.prunedBranches++;
          return false;
        }
        for (const { edge, pairs } of rows) {
          const ordered = [...pairs].sort((a, b) => {
            const reference =
                Number(pairKey(b) === edge.referencePair) -
                Number(pairKey(a) === edge.referencePair),
              direct = Number(b.direct) - Number(a.direct),
              length = a.distanceLowerBound - b.distanceLowerBound;
            return context.settings.routing.preferShortRoutes
              ? direct ||
                  length ||
                  reference ||
                  compareIds(pairKey(a), pairKey(b))
              : reference ||
                  direct ||
                  length ||
                  compareIds(pairKey(a), pairKey(b));
          });
          run.tick(ordered.length);
          for (const pair of ordered) {
            const id = pairKey(pair),
              rng = pair.direct
                ? undefined
                : run.random(
                    await context.randomStreams.create(
                      routingStreamPath(
                        model.placementIdentity,
                        model.upstream.composition.execution.attemptIndex,
                        model.upstream.graph.execution.graphAttemptIndex,
                        model.placement.execution.placementAttemptIndex,
                        attempt,
                        node,
                        edge.edgeKey,
                        id,
                      ),
                    ),
                  );
            for (const candidate of corridorPathCandidates(
              state,
              edge,
              pair,
              rng,
            )) {
              const issue = state.register(candidate);
              if (issue) {
                run.metrics.prunedBranches++;
                run.report(issue);
                continue;
              }
              if (registeredBefore.has(edge.edgeKey))
                run.metrics.rerouteCount++;
              registeredBefore.add(edge.edgeKey);
              if (
                lastPairs.has(edge.edgeKey) &&
                lastPairs.get(edge.edgeKey) !== id
              )
                run.metrics.connectorReassignments++;
              lastPairs.set(edge.edgeKey, id);
              if (await search()) return true;
              run.backtrack();
              state.release(edge.edgeKey);
            }
          }
        }
        return false;
      };
      if (await search()) {
        const issue = validateCorridorsUsingModel(model, solution!, run, true);
        if (issue) throw new RoutingStop("invalid-input", issue);
        if (solution!.statistics.additionalPhysicalAdjacencyCount)
          run.report(
            routingIssue(
              "ROUTING_ADDITIONAL_PHYSICAL_ADJACENCY",
              "許可された通路合流により追加の物理的直接到達関係が生じました。",
              { count: solution!.statistics.additionalPhysicalAdjacencyCount },
            ),
          );
        for (const a of solution!.physicalAdjacency)
          if (a.forbiddenRuleIds.length)
            run.report(
              routingIssue(
                "ROUTING_FORBIDDEN_THEME_PHYSICAL_ADJACENCY",
                "論理隣接は禁止されたTheme間に、合流による物理到達関係があります。",
                {
                  sourceRoomKey: a.sourceRoomKey,
                  targetRoomKey: a.targetRoomKey,
                  ruleIds: JSON.stringify(a.forbiddenRuleIds),
                },
              ),
            );
        run.report(
          routingIssue(
            "ROUTING_GENERATED",
            "全論理辺の経路・最終Connector割り当て・通常ネットワークの物理連結性を検証しました。",
          ),
          "info",
        );
        return deepFreeze({
          status: "success",
          plan: solution!,
          diagnostics: run.diagnostics,
          metrics: run.metrics,
        });
      }
    }
    throw new RoutingStop(
      "search-exhausted",
      routingIssue(
        "ROUTING_SEARCH_EXHAUSTED",
        "有限のペア・代替経路・探索順・再開始回数内で全経路を発見できませんでした。",
        { scope: "placement", retryRecommendation: "retry-placement" },
      ),
    );
  } catch (e) {
    const stop =
      e instanceof RoutingStop
        ? e
        : new RoutingStop(
            e instanceof RandomError && e.code === "RANDOM_RETRY_LIMIT_EXCEEDED"
              ? "search-exhausted"
              : "invalid-input",
            routingIssue(
              e instanceof RandomError
                ? `ROUTING_${e.code}`
                : "ROUTING_INVALID_INPUT",
              e instanceof Error ? e.message : "通路生成の入力が不正です。",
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
