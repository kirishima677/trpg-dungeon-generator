import type { GenerationContext } from "../context";
import { isGenerationContext } from "../context";
import type { RoomCompositionPlan } from "../composition";
import type { DungeonGraphPlan } from "../graph";
import type { RoomPlacementPlan } from "../placement";
import type { CorridorPlan } from "../corridors";
import type { FactionTerritoryPlan } from "../factions";
import { record } from "../profile";
import { isGenerationWorkBudget } from "../workBudget";
import { deepFreeze } from "../canonical";
import { RandomError } from "../../random";
import { EncounterRun, EncounterStop, encounterIssue } from "./runtime";
import { prepareEncounterModel } from "./model";
import {
  EncounterSearchState,
  generateRequiredEntities,
  generateEncounterEntities,
  generateOptionalContents,
} from "./search";
import { finalizeEncounterEntityPlan } from "./plan";
import { validateEncounterEntitiesUsingModel } from "./validation";
import type {
  EncounterEntityGenerationOptions,
  EncounterEntityGenerationResult,
} from "./types";
export async function generateEncountersAndEntities(
  context: GenerationContext,
  composition: RoomCompositionPlan,
  graph: DungeonGraphPlan,
  placement: RoomPlacementPlan,
  corridors: CorridorPlan,
  factions: FactionTerritoryPlan,
  options: EncounterEntityGenerationOptions = {},
): Promise<EncounterEntityGenerationResult> {
  const run = new EncounterRun(context, options);
  try {
    if (!isGenerationContext(context))
      throw new EncounterStop(
        "invalid-input",
        encounterIssue(
          "ENCOUNTER_INVALID_CONTEXT",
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
      throw new EncounterStop(
        "invalid-input",
        encounterIssue(
          "ENCOUNTER_INVALID_OPTIONS",
          "試行番号・共有予算・中断指定が不正です。",
        ),
      );
    run.tick();
    const model = await prepareEncounterModel(
        context,
        composition,
        graph,
        placement,
        corridors,
        factions,
        run,
      ),
      state = new EncounterSearchState(model, run);
    generateRequiredEntities(state);
    await generateEncounterEntities(state, attempt as number);
    await generateOptionalContents(state, attempt as number);
    const plan = finalizeEncounterEntityPlan(
        model,
        state.encounters,
        state.entities,
        state.encounterDecisions,
        state.optionalDecisions,
        state.skippedEntries,
        attempt as number,
        run,
      ),
      issue = validateEncounterEntitiesUsingModel(model, plan, run, true);
    if (issue) throw new EncounterStop("invalid-input", issue);
    for (const d of plan.encounterDecisions)
      if (d.generated < d.requested)
        run.report(
          encounterIssue(
            d.status === "no-template"
              ? "ENCOUNTER_NO_ELIGIBLE_TEMPLATE"
              : "ENCOUNTER_REQUESTED_COUNT_UNFILLED",
            "任意Encounterの希望数を満たせませんでした。",
            {
              roomKey: d.roomKey,
              reason: d.status,
              requested: d.requested,
              generated: d.generated,
              retryRecommendation: "none",
            },
          ),
        );
    for (const d of plan.optionalDecisions)
      if (d.generated < d.requested)
        run.report(
          encounterIssue(
            "ENTITY_OPTIONAL_CONTENT_SKIPPED",
            "独立Optional Contentの希望Group数を満たせませんでした。",
            {
              roomKey: d.roomKey,
              kind: d.kind,
              reason: d.status,
              requested: d.requested,
              generated: d.generated,
            },
          ),
        );
    if (plan.skippedEntries.length)
      run.report(
        encounterIssue(
          "ENCOUNTER_OPTIONAL_ENTRY_SKIPPED",
          "Encounterの任意Entryを条件・容量に従ってスキップしました。",
          { count: plan.skippedEntries.length },
        ),
      );
    run.report(
      encounterIssue(
        "ENCOUNTER_ENTITIES_GENERATED",
        "必須Content・Encounter・Entity・由来・所属・容量・統計を検証しました。",
        { encounters: plan.encounters.length, entities: plan.entities.length },
      ),
      "info",
    );
    return deepFreeze({
      status: "success",
      plan,
      diagnostics: run.diagnostics,
      metrics: run.metrics,
    });
  } catch (e) {
    const stop =
      e instanceof EncounterStop
        ? e
        : new EncounterStop(
            e instanceof RandomError && e.code === "RANDOM_RETRY_LIMIT_EXCEEDED"
              ? "search-exhausted"
              : "invalid-input",
            encounterIssue(
              e instanceof RandomError
                ? `ENCOUNTER_${e.code}`
                : "ENCOUNTER_INVALID_INPUT",
              e instanceof Error
                ? e.message
                : "Encounter・Entity生成入力が不正です。",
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
