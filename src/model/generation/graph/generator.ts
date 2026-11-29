import type { GenerationContext } from "../context";
import { isGenerationContext } from "../context";
import { isGenerationWorkBudget } from "../workBudget";
import { record } from "../profile";
import { deepFreeze } from "../canonical";
import { pickOne, weightedPick, RandomError } from "../../random";
import type { RandomSource } from "../../random";
import type { RoomCompositionPlan } from "../composition/types";
import type {
  DungeonGraphOptions,
  DungeonGraphResult,
  GeneratedConnectionType,
  GraphEdgeReason,
} from "./types";
import { DUNGEON_GRAPH_VERSION, GRAPH_LIMITS } from "./types";
import { GraphRun, GraphStop } from "./runtime";
import { prepareGraphInput } from "./input";
import { buildGraphModel } from "./model";
import type { GraphModel, PotentialEdge } from "./model";
import { GraphState, isGraphChange } from "./state";
import { edgePreference } from "./scoring";
import { finalizeGraph } from "./plan";
import { validateGraphUsingModel } from "./validation";

export const graphStreamPath = (
  identity: string,
  compositionAttempt: number,
  graphAttempt: number,
  stage: string,
  node?: number,
  edge?: number,
) => [
  "dungeon-graph",
  DUNGEON_GRAPH_VERSION,
  identity,
  `composition-attempt-${compositionAttempt}`,
  `graph-attempt-${graphAttempt}`,
  stage,
  ...(node === undefined ? [] : [`node-${node}`]),
  ...(edge === undefined ? [] : [`edge-${edge}`]),
];
function initialTargets(model: GraphModel, run: GraphRun): number[] {
  const n = model.composition.roomCount,
    seen = new Set([0]),
    queue = [0];
  for (let i = 0; i < queue.length; i++)
    for (const index of model.incident[queue[i]]) {
      run.tick();
      const e = model.potentials[index];
      if (!e.types.some((t) => t !== "secret")) continue;
      const next = e.a === queue[i] ? e.b : e.a;
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  if (seen.size !== n)
    throw new GraphStop("proven-impossible", {
      code: "GRAPH_POTENTIAL_NORMAL_GRAPH_DISCONNECTED",
      message: "この構成の潜在通常接続グラフが分断されています。",
      context: {
        scope: "composition",
        retryRecommendation: "retry-composition",
      },
    });
  if (model.demands.some((d) => !d.edges.length))
    throw new GraphStop("proven-impossible", {
      code: "GRAPH_REQUIRED_ADJACENCY_UNSATISFIED",
      message: "必須隣接要求に使用できる候補辺がありません。",
      context: {
        scope: "composition",
        retryRecommendation: "retry-composition",
      },
    });
  const s = model.context.settings.topology,
    maxEdges = Math.min(
      model.potentials.length,
      (n * (n - 1)) / 2,
      Math.floor(model.maxDegrees.reduce((a, b) => a + b, 0) / 2),
    );
  const min = Math.max(
      s.additionalConnectionCount.min,
      model.composition.topologyFeasibility.requiredAdjacencyEdgeLowerBound -
        (n - 1),
    ),
    max = Math.min(s.additionalConnectionCount.max, maxEdges - (n - 1)),
    values: number[] = [];
  for (let k = min; k <= max; k++) {
    run.tick();
    values.push(k);
  }
  if (!values.length)
    throw new GraphStop("proven-impossible", {
      code: "GRAPH_EDGE_COUNT_INFEASIBLE",
      message:
        "指定された追加接続数と、この構成の辺数・次数上限が両立しません。",
      context: {
        scope: "composition",
        retryRecommendation: "retry-composition",
      },
    });
  return values;
}
function stageChoices(
  state: GraphState,
  components: number[][],
): { edges: PotentialEdge[]; reason: GraphEdgeReason } | undefined {
  const { model, run } = state;
  let best: number[] | undefined,
    bestKey = "";
  for (let i = 0; i < model.demands.length; i++) {
    run.tick();
    if (state.demandCounts[i] > 0) continue;
    const demand = model.demands[i],
      live: number[] = [];
    for (const index of demand.edges) {
      run.tick();
      const edge = model.potentials[index];
      if (edge.types.some((t) => state.canTry(edge, t))) live.push(index);
    }
    const key = JSON.stringify([
      model.composition.rooms[demand.source].key,
      demand.ruleId,
    ]);
    if (
      best === undefined ||
      live.length < best.length ||
      (live.length === best.length && key < bestKey)
    ) {
      best = live;
      bestKey = key;
    }
  }
  if (best !== undefined)
    return {
      edges: best.map((i) => model.potentials[i]),
      reason: "required-adjacency",
    };
  if (components.length > 1) {
    const component = [...components].sort(
        (a, b) => a.length - b.length || a[0] - b[0],
      )[0],
      inside = new Set(component),
      indices = new Set<number>();
    for (const i of component)
      for (const index of model.incident[i]) {
        run.tick();
        const e = model.potentials[index];
        if (inside.has(e.a) && inside.has(e.b)) continue;
        if (e.types.some((t) => t !== "secret" && state.canTry(e, t)))
          indices.add(index);
      }
    return {
      edges: [...indices].sort((a, b) => a - b).map((i) => model.potentials[i]),
      reason: "connectivity",
    };
  }
  return {
    edges: model.potentials.filter((e) => {
      run.tick();
      return e.types.some((t) => state.canTry(e, t));
    }),
    reason: "additional-connection",
  };
}
export async function generateDungeonGraph(
  context: GenerationContext,
  composition: RoomCompositionPlan,
  options: DungeonGraphOptions = {},
): Promise<DungeonGraphResult> {
  const run = new GraphRun(context, options);
  try {
    if (!isGenerationContext(context))
      throw new GraphStop("invalid-input", {
        code: "GRAPH_INVALID_CONTEXT",
        message: "構築済みのGeneration Contextが必要です。",
      });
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
      throw new GraphStop("invalid-input", {
        code: "GRAPH_INVALID_OPTIONS",
        message: "試行番号・処理予算・キャンセル指定が不正です。",
      });
    run.tick();
    const input = await prepareGraphInput(context, composition, run),
      model = buildGraphModel(context, input.composition, input.identity, run),
      targets = initialTargets(model, run),
      settings = context.settings;
    for (
      let retry = 0;
      retry < settings.limits.maxGraphAttempts &&
      retry <= Number.MAX_SAFE_INTEGER - (start as number);
      retry++
    ) {
      run.tick();
      run.metrics.attempts++;
      const attempt = (start as number) + retry;
      const stream = async (stage: string, node?: number, edge?: number) =>
        run.random(
          await context.randomStreams.create(
            graphStreamPath(
              input.identity,
              input.composition.execution.attemptIndex,
              attempt,
              stage,
              node,
              edge,
            ),
          ),
        );
      let additional: number;
      if (targets.length === 1) additional = targets[0];
      else {
        const rng = await stream("edge-count");
        run.tick(3 * targets.length);
        additional =
          settings.topology.style === "loop-rich"
            ? weightedPick(
                rng,
                targets.map((value) => ({
                  value,
                  weight: Math.min(1024, 1 + value - targets[0]),
                })),
              )
            : pickOne(rng, targets);
      }
      const state = new GraphState(
          model,
          input.composition.roomCount - 1 + additional,
          run,
        ),
        failed = new Set<string>();
      let nodeNumber = 0;
      const search = async (): Promise<boolean> => {
        // Yield the JavaScript stack even through long runs of forced choices.
        await Promise.resolve();
        run.tick();
        run.metrics.searchNodes++;
        const node = nodeNumber++,
          components = state.components(),
          remaining = state.targetEdges - state.edges.length;
        if (
          remaining < components.length - 1 ||
          model.potentials.length - state.used.size < remaining
        ) {
          run.metrics.prunedBranches++;
          return false;
        }
        let freeEndpoints = 0;
        for (let i = 0; i < model.maxDegrees.length; i++) {
          run.tick();
          freeEndpoints += model.maxDegrees[i] - state.adjacency[i].size;
        }
        if (freeEndpoints < 2 * remaining) {
          run.metrics.prunedBranches++;
          return false;
        }
        if (!remaining)
          return (
            components.length === 1 && state.demandCounts.every((n) => n > 0)
          );
        run.tick(state.edges.length + 1);
        const key = state.edges
          .map((e) => `${e.edge.index}:${e.type}`)
          .sort()
          .join("|");
        if (failed.has(key)) {
          run.metrics.memoHits++;
          return false;
        }
        const phase = stageChoices(state, components)!;
        if (!phase.edges.length) {
          run.metrics.prunedBranches++;
          return false;
        }
        const choices = phase.edges.map((value) => ({
          value,
          weight: edgePreference(state, value),
        }));
        let edgeRng: RandomSource | undefined;
        while (choices.length) {
          run.tick(3 * choices.length);
          if (choices.length > 1 && !edgeRng)
            edgeRng = await stream(phase.reason, node);
          const chosen =
            choices.length === 1
              ? choices[0].value
              : weightedPick(edgeRng!, choices);
          const selected = choices.find((c) => c.value === chosen)!;
          choices.splice(choices.indexOf(selected), 1);
          const edge = selected.value;
          const available = edge.types.filter(
            (t) =>
              (phase.reason !== "connectivity" || t !== "secret") &&
              state.canTry(edge, t),
          );
          const groups =
            phase.reason === "required-adjacency"
              ? [
                  available.filter((t) => t !== "secret"),
                  available.filter((t) => t === "secret"),
                ]
              : [available];
          const types: GeneratedConnectionType[] = [];
          let typeRng: RandomSource | undefined;
          for (const group of groups) {
            const pending = [...group];
            while (pending.length) {
              run.tick(pending.length);
              if (pending.length > 1 && !typeRng)
                typeRng = await stream("connection-types", node, edge.index);
              const type =
                pending.length === 1
                  ? pending[0]
                  : weightedPick(
                      typeRng!,
                      pending.map((value) => ({
                        value,
                        weight: settings.topology.connectionTypeWeights[value],
                      })),
                    );
              types.push(type);
              pending.splice(pending.indexOf(type), 1);
            }
          }
          for (const type of types) {
            const change = state.add(edge, type, phase.reason);
            if (!isGraphChange(change)) {
              run.metrics.prunedBranches++;
              run.report(change);
              continue;
            }
            if (await search()) return true;
            run.backtrack();
            state.undo(change);
          }
        }
        if (failed.size < GRAPH_LIMITS.memoStates) failed.add(key);
        return false;
      };
      if (await search()) {
        const plan = finalizeGraph(state, attempt),
          issue = validateGraphUsingModel(model, plan, run, true);
        if (issue) throw new GraphStop("invalid-input", issue);
        run.metrics.validGraphCount++;
        run.report(
          {
            code: "GRAPH_GENERATED",
            message:
              "通常接続で連結した論理グラフを生成しました。物理配置と通路は後続工程で評価します。",
          },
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
    throw new GraphStop("search-exhausted", {
      code: "GRAPH_ATTEMPT_LIMIT",
      message: "試行回数上限までに有効なグラフを発見できませんでした。",
      context: {
        scope: "composition",
        retryRecommendation: "retry-composition",
      },
    });
  } catch (e) {
    const stop =
      e instanceof GraphStop
        ? e
        : new GraphStop(
            e instanceof RandomError && e.code === "RANDOM_RETRY_LIMIT_EXCEEDED"
              ? "search-exhausted"
              : "invalid-input",
            {
              code:
                e instanceof RandomError
                  ? `GRAPH_${e.code}`
                  : "GRAPH_INVALID_INPUT",
              message:
                e instanceof Error ? e.message : "グラフ入力が不正です。",
            },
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
