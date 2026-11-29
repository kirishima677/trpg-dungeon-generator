import { isGenerationContext } from "../context";
import type { GenerationContext } from "../context";
import { canonicalSerialize } from "../canonical";
import { record } from "../profile";
import { CompositionRun, CompositionStop } from "./runtime";
import { buildCompositionCandidates, modelForRoomCount } from "./candidates";
import type { CompositionCandidate } from "./candidates";
import { CompositionState } from "./state";
import { evaluateComposition, roomKey } from "./feasibility";
import { finalizeComposition } from "./plan";
import type {
  CompositionIssue,
  RoomCompositionPlan,
  RoomCompositionValidationResult,
} from "./types";
import {
  COMPOSITION_LIMITS,
  COMPOSITION_SCHEMA_VERSION,
  ROOM_COMPOSITION_VERSION,
} from "./types";
const invalid = (message: string): CompositionIssue => ({
  code: "COMPOSITION_PLAN_INVALID",
  message,
});

/** Rebuild provenance, candidates, capabilities, constraints and aggregates without RNG.
 * The generator shares only immutable resolved candidates, never its search state. */
export function validatePlanUsingCandidates(
  context: GenerationContext,
  value: unknown,
  run: CompositionRun,
  base: readonly CompositionCandidate[],
  generated = false,
): CompositionIssue | undefined {
  try {
    let text: string;
    try {
      text = canonicalSerialize(value);
    } catch (error) {
      if (generated)
        throw new CompositionStop("budget-exceeded", {
          code: "COMPOSITION_PLAN_SIZE_LIMIT",
          message:
            "構成PlanのJSON出力に必要な容量・要素数が上限を超えています。",
        });
      throw error;
    }
    run.tick(1 + Math.ceil(text.length / 1024));
    if (new TextEncoder().encode(text).length > COMPOSITION_LIMITS.planBytes) {
      if (generated)
        throw new CompositionStop("budget-exceeded", {
          code: "COMPOSITION_PLAN_SIZE_LIMIT",
          message: "構成Planは20 MiBまでです。",
        });
      return invalid("構成Planは20 MiBまでです。");
    }
    const p = record(value) as unknown as RoomCompositionPlan;
    if (
      p.schemaVersion !== COMPOSITION_SCHEMA_VERSION ||
      p.compositionVersion !== ROOM_COMPOSITION_VERSION
    )
      return invalid("未対応の構成Planバージョンです。");
    if (
      canonicalSerialize(p.inputFingerprint) !==
        canonicalSerialize(context.recipe.inputFingerprint) ||
      p.execution?.seed !== context.recipe.seed ||
      p.execution?.generatorVersion !== context.recipe.generatorVersion ||
      canonicalSerialize(p.execution?.randomVersion) !==
        canonicalSerialize(context.recipe.randomVersion)
    )
      return invalid(
        "構成Planと元Recipeの入力・シード・バージョンが一致しません。",
      );
    if (
      !Number.isSafeInteger(p.execution?.attemptIndex) ||
      p.execution.attemptIndex < 0
    )
      return invalid("構成Planの試行番号が不正です。");
    if (
      !Number.isSafeInteger(p.roomCount) ||
      p.roomCount < context.settings.scale.roomCount.min ||
      p.roomCount > context.settings.scale.roomCount.max ||
      !Array.isArray(p.rooms) ||
      p.rooms.length !== p.roomCount
    )
      return invalid("構成Planの部屋数が不正です。");
    const model = modelForRoomCount(context, base, p.roomCount, run),
      state = new CompositionState(model, context, run);
    let issue = state.initialize();
    if (issue) return issue;
    const verify = (start: number) => {
      for (let i = start; i < state.slots.length; i++) {
        run.tick();
        const slot = state.slots[i],
          room = p.rooms[i];
        if (
          !room ||
          room.key !== roomKey(i) ||
          room.roomThemeId !== slot.candidate.roomThemeId ||
          canonicalSerialize(room.reason) !== canonicalSerialize(slot.reason)
        )
          return invalid(
            "部屋のキー・Theme・必須／隣接追加の由来が一致しません。",
          );
      }
    };
    issue = verify(0);
    if (issue) return issue;
    while (state.slots.length < p.roomCount) {
      const start = state.slots.length,
        room = p.rooms[start];
      if (!room || room.reason?.type !== "weighted-selection")
        return invalid(
          "追加の部屋は適格な任意選択または必要な依存枠である必要があります。",
        );
      const c =
        room.roomThemeId === null
          ? model.candidates.find((c) => c.roomThemeId === null)
          : model.byTheme.get(room.roomThemeId);
      if (!c || c.weight <= 0)
        return invalid(
          "任意選択したRoom Themeまたは未設定部屋が適格ではありません。",
        );
      issue =
        state.add(c, { type: "weighted-selection" }) ??
        state.closeDependencies() ??
        state.partialIssue() ??
        verify(start);
      if (issue) return issue;
    }
    issue = state.partialIssue();
    if (issue) return issue;
    const evaluation = evaluateComposition(context, model, state.slots, run);
    if (!evaluation.valid) return evaluation.issue;
    run.tick(model.candidates.length + model.rules.length + state.slots.length);
    const expected = finalizeComposition(
      context,
      model,
      state.slots,
      evaluation.evaluation,
      p.execution.attemptIndex,
    );
    if (canonicalSerialize(expected) !== text)
      return invalid(
        "Piece・回転・Connector・必須Content・隣接規則・集計情報が再計算結果と一致しません。",
      );
  } catch (error) {
    if (error instanceof CompositionStop) throw error;
    return invalid(
      error instanceof Error ? error.message : "構成Planの形式が不正です。",
    );
  }
}
export function validateRoomCompositionPlan(
  context: GenerationContext,
  plan: unknown,
): RoomCompositionValidationResult {
  const run = new CompositionRun(context);
  try {
    if (!isGenerationContext(context))
      throw new CompositionStop(
        "invalid-input",
        invalid("Recipeから構築済みのGeneration Contextが必要です。"),
      );
    run.tick();
    const base = buildCompositionCandidates(context, run),
      issue = validatePlanUsingCandidates(context, plan, run, base);
    if (issue) run.report(issue, "error", true, "INVALID");
    return {
      valid: !issue,
      diagnostics: run.diagnostics,
      metrics: run.metrics,
    };
  } catch (error) {
    const issue =
      error instanceof CompositionStop
        ? error.issue
        : invalid((error as Error).message);
    run.report(
      issue,
      "error",
      true,
      error instanceof CompositionStop && error.status === "budget-exceeded"
        ? "NOT_EVALUATED"
        : "INVALID",
    );
    return { valid: false, diagnostics: run.diagnostics, metrics: run.metrics };
  }
}
