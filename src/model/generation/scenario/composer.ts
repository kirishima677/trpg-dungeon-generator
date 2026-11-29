import type { GenerationContext } from "../context";
import { isGenerationContext } from "../context";
import type { RoomCompositionPlan } from "../composition";
import type { DungeonGraphPlan } from "../graph";
import type { RoomPlacementPlan } from "../placement";
import type { CorridorPlan } from "../corridors";
import type { FactionTerritoryPlan } from "../factions";
import type { EncounterEntityPlan } from "../encounters";
import { isGenerationWorkBudget } from "../workBudget";
import { record } from "../profile";
import { deepFreeze } from "../canonical";
import {
  shuffle,
  weightedSampleWithoutReplacement,
  RandomError,
} from "../../random";
import { ScenarioRun, ScenarioStop, scenarioIssue } from "./runtime";
import { prepareScenarioModel, normalDistances } from "./model";
import type { ScenarioModel } from "./model";
import {
  SCENARIO_TEMPLATES,
  resolveObjectiveCandidates,
  candidateKey,
} from "./templates";
import type { ObjectiveTargetCandidate } from "./templates";
import { makeObjective, makeClue, coreFromObjectives } from "./narrative";
import { finalizeScenarioPlan } from "./plan";
import { validateScenarioUsingModel } from "./validation";
import { SCENARIO_GENERATION_VERSION, SCENARIO_LIMITS } from "./types";
import type {
  ScenarioCompositionOptions,
  ScenarioCompositionResult,
  ScenarioCore,
  ScenarioClueSource,
} from "./types";
export const scenarioStreamPath = (
  scope: string,
  attempt: number,
  ...parts: string[]
) => [
  "scenario",
  SCENARIO_GENERATION_VERSION,
  scope,
  `scenario-attempt-${attempt}`,
  ...parts,
];
export function buildScenarioDraft(
  m: ScenarioModel,
  primary: ObjectiveTargetCandidate,
  start: string,
  secondaries: ObjectiveTargetCandidate[],
  run: ScenarioRun,
): ScenarioCore {
  const objectives = [
      makeObjective(m, primary, "primary", "objective-0001"),
      ...secondaries
        .slice(0, SCENARIO_LIMITS.secondaryObjectives)
        .map((c, i) =>
          makeObjective(
            m,
            c,
            "secondary",
            `objective-${String(i + 2).padStart(4, "0")}`,
          ),
        ),
    ],
    sources: ScenarioClueSource[] = [
      { kind: "gm-briefing" },
      { kind: "room", roomKey: start },
    ],
    clues = sources.map((s, i) => {
      run.tick();
      run.metrics.clueCandidateEvaluations++;
      return makeClue(
        m,
        objectives[0],
        s,
        `clue-${String(i + 1).padStart(4, "0")}`,
      );
    });
  if (
    primary.kind !== "explore-location" &&
    primary.kind !== "discover-location"
  )
    objectives[0].successCondition = {
      kind: "all",
      conditions: [
        objectives[0].successCondition,
        {
          kind: "any",
          conditions: clues.map((c) => ({
            kind: "clue-acquired",
            clueKey: c.key,
          })),
        },
      ],
    };
  return coreFromObjectives(m, start, objectives, clues);
}
export async function composeScenario(
  context: GenerationContext,
  composition: RoomCompositionPlan,
  graph: DungeonGraphPlan,
  placement: RoomPlacementPlan,
  corridors: CorridorPlan,
  factions: FactionTerritoryPlan,
  contents: EncounterEntityPlan,
  options: ScenarioCompositionOptions = {},
): Promise<ScenarioCompositionResult> {
  const run = new ScenarioRun(context, options);
  try {
    if (!isGenerationContext(context))
      throw new ScenarioStop(
        "invalid-input",
        scenarioIssue(
          "SCENARIO_INVALID_CONTEXT",
          "構築済みContextが必要です。",
        ),
      );
    const raw = record(options, ["attemptIndex", "budget", "signal"]),
      attempt = raw.attemptIndex ?? 0;
    if (
      !Number.isSafeInteger(attempt) ||
      (attempt as number) < 0 ||
      (raw.budget !== undefined && !isGenerationWorkBudget(raw.budget)) ||
      (raw.signal !== undefined &&
        (!raw.signal ||
          typeof (raw.signal as { aborted: unknown }).aborted !== "boolean"))
    )
      throw new ScenarioStop(
        "invalid-input",
        scenarioIssue(
          "SCENARIO_INVALID_OPTIONS",
          "試行番号・共有予算・中断指定が不正です。",
        ),
      );
    run.tick();
    const m = await prepareScenarioModel(
        context,
        composition,
        graph,
        placement,
        corridors,
        factions,
        contents,
        run,
      ),
      all = SCENARIO_TEMPLATES.filter((t) => t.weight > 0).map((t) => ({
        template: t,
        candidates: resolveObjectiveCandidates(m, t, run),
      })),
      hasComplex =
        m.contents.entities.length > 0 ||
        m.contents.encounters.length > 0 ||
        m.upstream.factions.factions.length > 0 ||
        [...m.facts.connectionsByKey.values()].some((e) => e.type === "secret"),
      eligible = all.filter(
        (r) =>
          r.candidates.length && r.template.id !== "exploration" && hasComplex,
      ),
      rng = run.random(
        await context.randomStreams.create(
          scenarioStreamPath(m.streamIdentity, attempt as number, "template"),
        ),
      ),
      ordered = eligible.length
        ? weightedSampleWithoutReplacement(
            rng,
            eligible.map((r) => ({ value: r, weight: r.template.weight })),
            eligible.length,
          )
        : [];
    const fallback = all.find((r) => r.template.id === "exploration")!;
    ordered.push(fallback);
    const starts = shuffle(
        run.random(
          await context.randomStreams.create(
            scenarioStreamPath(
              m.streamIdentity,
              attempt as number,
              "starting-location",
            ),
          ),
        ),
        m.upstream.rooms,
      )
        .sort(
          (a, b) =>
            a.physicalAdjacencyCount - b.physicalAdjacencyCount ||
            a.occupiedCellCount - b.occupiedCellCount,
        )
        .slice(0, SCENARIO_LIMITS.starts),
      other = new Map<string, ObjectiveTargetCandidate>();
    for (const row of all)
      for (const c of row.candidates) {
        run.tick();
        if (!other.has(candidateKey(c))) other.set(candidateKey(c), c);
      }
    for (const row of ordered) {
      const targets = shuffle(
        run.random(
          await context.randomStreams.create(
            scenarioStreamPath(
              m.streamIdentity,
              attempt as number,
              "primary-objective",
              row.template.id,
            ),
          ),
        ),
        row.candidates,
      )
        .sort((a, b) => b.score - a.score)
        .slice(0, SCENARIO_LIMITS.targetsPerTemplate);
      for (const start of starts)
        for (const primary of targets) {
          run.scenarioAttempt();
          const distances = normalDistances(m, start.roomKey, run);
          if (!distances.has(primary.roomKey)) {
            run.backtrack();
            continue;
          }
          const secondary = shuffle(
              run.random(
                await context.randomStreams.create(
                  scenarioStreamPath(
                    m.streamIdentity,
                    attempt as number,
                    "secondary-objectives",
                    row.template.id,
                    start.roomKey,
                    String(row.candidates.indexOf(primary)),
                  ),
                ),
              ),
              [...other.values()].filter(
                (c) =>
                  candidateKey(c) !== candidateKey(primary) &&
                  distances.has(c.roomKey),
              ),
            ).slice(0, SCENARIO_LIMITS.secondaryObjectives),
            core = buildScenarioDraft(
              m,
              primary,
              start.roomKey,
              secondary,
              run,
            ),
            plan = finalizeScenarioPlan(m, core, attempt as number, run),
            issue = validateScenarioUsingModel(m, plan, run, true);
          if (issue) {
            run.report(issue);
            run.backtrack();
            continue;
          }
          if (row.template.id === "exploration")
            run.report(
              scenarioIssue(
                "SCENARIO_FALLBACK_TEMPLATE_USED",
                "有効な部屋を利用する探索型シナリオを構成しました。",
                { retryRecommendation: "none" },
              ),
            );
          run.report(
            scenarioIssue(
              "SCENARIO_START_LOCATION_UNDEFINED",
              "開始部屋は推奨候補です。外部入口を生成・推定していません。",
            ),
          );
          if (
            plan.constraintEvaluation.feasibility === "requires-gm-adjudication"
          )
            run.report(
              scenarioIssue(
                "SCENARIO_GM_ASSUMPTION_REQUIRED",
                "情報提示・具体的な達成方法はGMが採用・判定する条件として明示しました。",
              ),
            );
          run.report(
            scenarioIssue(
              "SCENARIO_COMPOSED",
              "主要目的・対象・通常到達性・進行条件・Guide・公開分離を検証しました。",
              { templateId: row.template.id },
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
    throw new ScenarioStop(
      "search-exhausted",
      scenarioIssue(
        "SCENARIO_SEARCH_EXHAUSTED",
        "有限のTemplate・開始候補・対象の範囲で有効なシナリオを発見できませんでした。",
        { retryRecommendation: "retry-scenario" },
      ),
    );
  } catch (e) {
    const stop =
      e instanceof ScenarioStop
        ? e
        : new ScenarioStop(
            e instanceof RandomError && e.code === "RANDOM_RETRY_LIMIT_EXCEEDED"
              ? "search-exhausted"
              : "invalid-input",
            scenarioIssue(
              e instanceof RandomError
                ? `SCENARIO_${e.code}`
                : "SCENARIO_INVALID_INPUT",
              e instanceof Error ? e.message : "シナリオ入力が不正です。",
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
