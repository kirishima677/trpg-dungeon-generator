import type { GenerationContext } from '../context';
import { isGenerationContext } from '../context';
import { canonicalSerialize, compareIds } from '../canonical';
import { EncounterRun, EncounterStop, encounterIssue } from './runtime';
import { prepareEncounterModel } from './model';
import type { EncounterModel } from './model';
import { finalizeEncounterEntityPlan } from './plan';
import { GENERATION_ENTITY_LIMITS } from './types';
import type { EncounterEntityPlan, EncounterEntityValidationResult, EncounterIssue } from './types';
import { same, invalid } from './validation/state';
import { checkPlanEnvelope } from './validation/envelope';
import { checkEncounters } from './validation/encounters';
import { checkEntities } from './validation/entities';
import { checkRoomDecisions } from './validation/decisions';
import { checkEntryCoverage } from './validation/coverage';

export function normalizeEncounterEntityOrder(
  value: unknown,
): EncounterEntityPlan {
  const p = JSON.parse(canonicalSerialize(value)) as EncounterEntityPlan;
  p.encounters.sort((a, b) => compareIds(a.key, b.key));
  p.entities.sort((a, b) => compareIds(a.key, b.key));
  for (const e of p.encounters) {
    e.entityKeys.sort(compareIds);
    e.roleBindings.sort((a, b) => compareIds(a.roleId, b.roleId));
  }
  p.encounterDecisions.sort((a, b) => compareIds(a.roomKey, b.roomKey));
  p.optionalDecisions.sort(
    (a, b) => compareIds(a.roomKey, b.roomKey) || compareIds(a.kind, b.kind),
  );
  p.skippedEntries.sort(
    (a, b) =>
      compareIds(a.encounterKey, b.encounterKey) ||
      compareIds(a.entryId, b.entryId),
  );
  return p;
}
/** Independent checks in their original first-error and Work order. */
export function validateEncounterEntitiesUsingModel(
  model: EncounterModel,
  value: unknown,
  run: EncounterRun,
  generated = false,
): EncounterIssue | undefined {
  try {
    const text = canonicalSerialize(value);
    run.tick(1 + Math.ceil(text.length / 1024));
    if (
      new TextEncoder().encode(text).length > GENERATION_ENTITY_LIMITS.planBytes
    ) {
      if (generated)
        throw new EncounterStop(
          "budget-exceeded",
          encounterIssue(
            "ENCOUNTER_PLAN_SIZE_LIMIT",
            "Planの12 MiB上限に達しました。",
          ),
        );
      return encounterIssue(
        "ENCOUNTER_PLAN_SIZE_LIMIT",
        "Planは12 MiBまでです。",
      );
    }
    const p = normalizeEncounterEntityOrder(value);
    const indexes = checkPlanEnvelope(model, p);
    const encounters = checkEncounters(model, p, run, indexes);
    const entities = checkEntities(model, p, run, indexes, encounters, generated);
    checkRoomDecisions(model, run, indexes, encounters, entities);
    checkEntryCoverage(model, p, run, indexes, encounters, entities);
    const expected = finalizeEncounterEntityPlan(
      model,
      p.encounters,
      p.entities,
      p.encounterDecisions,
      p.optionalDecisions,
      p.skippedEntries,
      p.execution.encounterAttemptIndex,
      run,
    );
    if (!same(p, expected))
      invalid(
        "識別情報・属性・部屋Summary・統計の独立再計算結果と一致しません。",
      );
  } catch (e) {
    if (e instanceof EncounterStop) {
      if (e.status !== "invalid-input") throw e;
      return e.issue;
    }
    return encounterIssue(
      "ENCOUNTER_ENTITY_PLAN_INVALID",
      e instanceof Error ? e.message : "Planが不正です。",
    );
  }
}
export async function validateEncounterEntityPlan(
  context: GenerationContext,
  composition: unknown,
  graph: unknown,
  placement: unknown,
  corridors: unknown,
  factions: unknown,
  plan: unknown,
): Promise<EncounterEntityValidationResult> {
  const run = new EncounterRun(context);
  try {
    if (!isGenerationContext(context))
      throw new EncounterStop(
        "invalid-input",
        encounterIssue(
          "ENCOUNTER_INVALID_CONTEXT",
          "構築済みContextが必要です。",
        ),
      );
    const model = await prepareEncounterModel(
      context,
      composition,
      graph,
      placement,
      corridors,
      factions,
      run,
    ),
      issue = validateEncounterEntitiesUsingModel(model, plan, run);
    if (issue) run.report(issue, "error", true, "INVALID");
    return {
      valid: !issue,
      diagnostics: run.diagnostics,
      metrics: run.metrics,
    };
  } catch (e) {
    const stop =
      e instanceof EncounterStop
        ? e
        : new EncounterStop(
          "invalid-input",
          encounterIssue(
            "ENCOUNTER_INVALID_INPUT",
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
