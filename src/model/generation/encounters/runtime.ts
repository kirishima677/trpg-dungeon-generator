import type { GenerationContext } from "../context";
import type { GenerationWorkBudget } from "../workBudget";
import type { GenerationDiagnostic } from "../preflight";
import type { CompositionFailureStatus } from "../composition/types";
import type { RandomSource } from "../../random";
import type {
  EncounterEntityGenerationOptions,
  EncounterEntityGenerationMetrics,
  EncounterIssue,
} from "./types";
import { GENERATION_ENTITY_LIMITS } from "./types";
export class EncounterStop extends Error {
  readonly status: CompositionFailureStatus;
  readonly issue: EncounterIssue;
  constructor(status: CompositionFailureStatus, issue: EncounterIssue) {
    super(issue.message);
    this.status = status;
    this.issue = issue;
  }
}
export class EncounterRun {
  readonly context: GenerationContext;
  readonly options: EncounterEntityGenerationOptions;
  readonly diagnostics: GenerationDiagnostic[] = [];
  private readonly seen = new Set<string>();
  readonly upstreamBudget: GenerationWorkBudget;
  readonly metrics: EncounterEntityGenerationMetrics = {
    attempts: 0,
    requiredEntryEvaluations: 0,
    encounterCandidateEvaluations: 0,
    applicabilityEvaluations: 0,
    roleCandidateEvaluations: 0,
    roleBindingAttempts: 0,
    contentCandidateEvaluations: 0,
    quantityResolutions: 0,
    entityGenerationAttempts: 0,
    skippedCandidates: 0,
    backtrackSteps: 0,
    workUnits: 0,
    upstreamValidationUnits: 0,
    randomWords: 0,
    suppressedDiagnostics: 0,
  };
  constructor(
    context: GenerationContext,
    options: EncounterEntityGenerationOptions = {},
  ) {
    this.context = context;
    this.options = options;
    const metrics = this.metrics;
    this.upstreamBudget = {
      get limit() {
        return context.settings.limits.maxTotalWorkUnits;
      },
      get used() {
        return metrics.workUnits;
      },
      get remaining() {
        return Math.min(
          context.settings.limits.maxTotalWorkUnits - metrics.workUnits,
          options.budget?.remaining ?? Infinity,
        );
      },
      consume: (units) => this.consume(units),
    };
  }
  private consume(units: number) {
    if (
      units >
        this.context.settings.limits.maxTotalWorkUnits -
          this.metrics.workUnits ||
      units > (this.options.budget?.remaining ?? Infinity)
    )
      return false;
    if (this.options.budget && !this.options.budget.consume(units))
      return false;
    this.metrics.workUnits += units;
    return true;
  }
  tick = (units = 1) => {
    if (this.options.signal?.aborted)
      throw new EncounterStop("cancelled", {
        code: "ENCOUNTER_CANCELLED",
        message: "Encounter・Entity生成を中断しました。",
      });
    if (!this.consume(units))
      throw new EncounterStop("budget-exceeded", {
        code: "ENCOUNTER_WORK_BUDGET_EXCEEDED",
        message: "Encounter・Entity生成の処理予算に達しました。",
        context: { workUnits: this.metrics.workUnits },
      });
  };
  encounterAttempt() {
    this.tick();
    if (
      this.metrics.attempts >= this.context.settings.limits.maxEncounterAttempts
    )
      throw new EncounterStop(
        "budget-exceeded",
        encounterIssue(
          "ENCOUNTER_ATTEMPT_LIMIT",
          "Encounter Templateの評価上限に達しました。",
          { retryRecommendation: "retry-encounter" },
        ),
      );
    this.metrics.attempts++;
  }
  backtrack() {
    this.tick();
    if (
      this.metrics.backtrackSteps >=
      this.context.settings.limits.maxBacktrackSteps
    )
      throw new EncounterStop("budget-exceeded", {
        code: "ENCOUNTER_BACKTRACK_LIMIT",
        message: "Encounter・Role探索の巻き戻し上限に達しました。",
      });
    this.metrics.backtrackSteps++;
  }
  random(source: RandomSource): RandomSource {
    return {
      nextUint32: () => {
        this.tick();
        this.metrics.randomWords++;
        return source.nextUint32();
      },
    };
  }
  report(
    issue: EncounterIssue,
    severity: GenerationDiagnostic["severity"] = "warning",
    terminal = false,
    state: GenerationDiagnostic["state"] = "NOT_EVALUATED",
  ) {
    const key = JSON.stringify([issue.code, issue.context ?? {}]);
    if (this.seen.has(key)) {
      if (terminal) {
        const d = this.diagnostics.find(
          (d) => JSON.stringify([d.code, d.context ?? {}]) === key,
        );
        if (d) Object.assign(d, { severity, state });
      }
      return;
    }
    if (this.diagnostics.length >= GENERATION_ENTITY_LIMITS.diagnostics) {
      this.metrics.suppressedDiagnostics++;
      if (!terminal) return;
      this.diagnostics.pop();
    }
    this.seen.add(key);
    this.diagnostics.push({
      ...issue,
      severity,
      state,
      stage: "encounter-entity-generation",
      category: "condition",
    });
  }
}
export const encounterIssue = (
  code: string,
  message: string,
  context?: Record<string, string | number>,
): EncounterIssue => ({ code, message, ...(context ? { context } : {}) });
