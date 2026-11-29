import { isGenerationContext } from "../context";
import type { GenerationContext } from "../context";
import { isGenerationWorkBudget } from "../workBudget";
import { deepFreeze } from "../canonical";
import { record } from "../profile";
import { pickOne, weightedPick, RandomError } from "../../random";
import type { RandomSource } from "../../random";
import { buildCompositionCandidates, modelForRoomCount } from "./candidates";
import type { CompositionCandidate } from "./candidates";
import { CompositionRun, CompositionStop } from "./runtime";
import { CompositionState } from "./state";
import { evaluateComposition } from "./feasibility";
import type { CompositionEvaluation } from "./feasibility";
import { finalizeComposition } from "./plan";
import { validatePlanUsingCandidates } from "./validation";
import type {
  RoomCompositionOptions,
  RoomCompositionResult,
  CompositionIssue,
} from "./types";
import { COMPOSITION_LIMITS, ROOM_COMPOSITION_VERSION } from "./types";

export const compositionStreamPath = (
  attempt: number,
  stage: "room-count" | "selection",
  node?: number,
) => [
  "room-composition",
  ROOM_COMPOSITION_VERSION,
  `attempt-${attempt}`,
  stage,
  ...(node === undefined ? [] : [`node-${node}`]),
];

export async function generateRoomComposition(
  context: GenerationContext,
  options: RoomCompositionOptions = {},
): Promise<RoomCompositionResult> {
  const run = new CompositionRun(context, options);
  try {
    if (!isGenerationContext(context))
      throw new CompositionStop("invalid-input", {
        code: "COMPOSITION_INVALID_CONTEXT",
        message: "Recipeから構築済みのGeneration Contextが必要です。",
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
      throw new CompositionStop("invalid-input", {
        code: "COMPOSITION_INVALID_OPTIONS",
        message: "試行番号・処理予算・キャンセル指定が不正です。",
      });
    run.tick();
    run.tick(context.diagnostics.length);
    let inputDiagnosticCount = 0;
    for (const d of context.diagnostics)
      if (d.severity === "warning") {
        if (inputDiagnosticCount++ >= COMPOSITION_LIMITS.inputDiagnostics) {
          run.metrics.suppressedDiagnostics++;
          continue;
        }
        run.report({
          code: d.code,
          message: d.message,
          ...(d.context ? { context: d.context } : {}),
        });
      }
    const base = buildCompositionCandidates(context, run),
      counts: number[] = [],
      s = context.settings;
    let lastIssue: CompositionIssue | undefined;
    for (
      let n = Math.max(
        s.scale.roomCount.min,
        context.preflight.requiredRoomCount,
      );
      n <= s.scale.roomCount.max;
      n++
    ) {
      run.tick();
      const model = modelForRoomCount(context, base, n, run),
        state = new CompositionState(model, context, run);
      let issue = state.initialize() ?? state.partialIssue();
      if (!issue && state.slots.length === n) {
        const result = evaluateComposition(context, model, state.slots, run);
        if (!result.valid) issue = result.issue;
      }
      if (issue) {
        lastIssue = issue;
        run.metrics.prunedBranches++;
        run.report(issue);
      } else counts.push(n);
    }
    if (!counts.length) {
      if (lastIssue) run.report(lastIssue, "error", true, "PROVEN_IMPOSSIBLE");
      throw new CompositionStop("proven-impossible", {
        code: "COMPOSITION_ROOM_COUNT_INFEASIBLE",
        message: "Profile範囲内に既知の必要条件を満たす部屋数がありません。",
      });
    }
    for (
      let retry = 0;
      retry < s.limits.maxCompositionAttempts &&
      retry <= Number.MAX_SAFE_INTEGER - (start as number);
      retry++
    ) {
      run.tick();
      run.metrics.attempts++;
      const attemptIndex = (start as number) + retry;
      const n =
        counts.length === 1
          ? counts[0]
          : pickOne(
              run.random(
                await context.randomStreams.create(
                  compositionStreamPath(attemptIndex, "room-count"),
                ),
                true,
              ),
              counts,
            );
      const model = modelForRoomCount(context, base, n, run),
        state = new CompositionState(model, context, run);
      const initial = state.initialize() ?? state.partialIssue();
      if (initial) {
        run.report(initial);
        continue;
      }
      const failed = new Set<string>();
      let nodeIndex = 0;
      const search = async (): Promise<CompositionEvaluation | undefined> => {
        run.tick();
        run.metrics.searchNodes++;
        const node = nodeIndex++;
        if (state.slots.length === n) {
          const result = evaluateComposition(context, model, state.slots, run);
          if (result.valid) return result.evaluation;
          run.metrics.prunedBranches++;
          run.report(result.issue);
          return;
        }
        run.tick(state.counts.length + 1);
        const key = JSON.stringify(state.counts);
        if (failed.has(key)) {
          run.metrics.memoHits++;
          return;
        }
        const choices: CompositionCandidate[] = [];
        for (const c of model.candidates) {
          run.tick();
          run.metrics.candidateEvaluations++;
          if (c.weight <= 0 || state.counts[c.index] >= c.maxCount) continue;
          if (!model.requiredRules.length) {
            const issue = state.partialIssue(c);
            if (!issue) choices.push(c);
            else {
              run.metrics.prunedBranches++;
              run.report(issue);
            }
            continue;
          }
          const checkpoint = state.slots.length,
            issue =
              state.add(c, { type: "weighted-selection" }) ??
              state.closeDependencies() ??
              state.partialIssue();
          if (!issue) choices.push(c);
          else {
            run.metrics.prunedBranches++;
            run.report(issue);
          }
          state.rollback(checkpoint);
        }
        if (!choices.length)
          run.report({
            code: "COMPOSITION_ZERO_TOTAL_WEIGHT",
            message: "残り枠に追加できる正の重みの候補がありません。",
          });
        let rng: RandomSource | undefined;
        while (choices.length) {
          run.tick(3 * choices.length);
          if (choices.length > 1 && !rng)
            rng = run.random(
              await context.randomStreams.create(
                compositionStreamPath(attemptIndex, "selection", node),
              ),
            );
          const c =
            choices.length === 1
              ? choices[0]
              : weightedPick(
                  rng!,
                  choices.map((value) => ({ value, weight: value.weight })),
                );
          choices.splice(choices.indexOf(c), 1);
          const checkpoint = state.slots.length,
            issue =
              state.add(c, { type: "weighted-selection" }) ??
              state.closeDependencies() ??
              state.partialIssue();
          if (!issue) {
            const result = await search();
            if (result) return result;
          } else {
            run.metrics.prunedBranches++;
            run.report(issue);
          }
          run.backtrack();
          state.rollback(checkpoint);
        }
        if (failed.size < COMPOSITION_LIMITS.memoStates) failed.add(key);
      };
      const evaluated = await search();
      if (evaluated) {
        run.tick(
          model.candidates.length + model.rules.length + state.slots.length,
        );
        const plan = finalizeComposition(
          context,
          model,
          state.slots,
          evaluated,
          attemptIndex,
        );
        const issue = validatePlanUsingCandidates(
          context,
          plan,
          run,
          base,
          true,
        );
        if (issue) throw new CompositionStop("invalid-input", issue);
        run.report(
          {
            code: "COMPOSITION_NECESSARY_CONDITIONS_SATISFIED",
            message:
              "構成段階の必要条件を満たしました。接続グラフの実現と物理配置は後続工程で評価します。",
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
    throw new CompositionStop("search-exhausted", {
      code: "COMPOSITION_ATTEMPT_LIMIT",
      message: "構成の試行回数上限までに有効な構成を発見できませんでした。",
    });
  } catch (error) {
    const stop =
      error instanceof CompositionStop
        ? error
        : new CompositionStop(
            error instanceof RandomError &&
            error.code === "RANDOM_RETRY_LIMIT_EXCEEDED"
              ? "search-exhausted"
              : "invalid-input",
            {
              code:
                error instanceof RandomError
                  ? `COMPOSITION_${error.code}`
                  : "COMPOSITION_INVALID_INPUT",
              message:
                error instanceof Error
                  ? error.message
                  : "構成生成の入力が不正です。",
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
