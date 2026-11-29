import type { GenerationContext } from "../context";
import type { GenerationWorkBudget } from "../workBudget";
import type { GenerationDiagnostic } from "../preflight";
import type { CompositionFailureStatus } from "../composition/types";
import type { RandomSource } from "../../random";
import type {
  ScenarioCompositionOptions,
  ScenarioCompositionMetrics,
  ScenarioIssue,
} from "./types";
import { SCENARIO_LIMITS } from "./types";
export class ScenarioStop extends Error {
  readonly status: CompositionFailureStatus;
  readonly issue: ScenarioIssue;
  constructor(status: CompositionFailureStatus, issue: ScenarioIssue) {
    super(issue.message);
    this.status = status;
    this.issue = issue;
  }
}
export class ScenarioRun {
  readonly context: GenerationContext;
  readonly options: ScenarioCompositionOptions;
  readonly diagnostics: GenerationDiagnostic[] = [];
  private readonly seen = new Set<string>();
  readonly upstreamBudget: GenerationWorkBudget;
  readonly metrics: ScenarioCompositionMetrics = {
    attempts: 0,
    templateEvaluations: 0,
    objectiveTargetEvaluations: 0,
    clueCandidateEvaluations: 0,
    reachabilityVisitedVertices: 0,
    reachabilityVisitedEdges: 0,
    dependencyEvaluations: 0,
    conditionEvaluations: 0,
    backtrackSteps: 0,
    workUnits: 0,
    upstreamValidationUnits: 0,
    randomWords: 0,
    suppressedDiagnostics: 0,
  };
  constructor(
    context: GenerationContext,
    options: ScenarioCompositionOptions = {},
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
      throw new ScenarioStop("cancelled", {
        code: "SCENARIO_CANCELLED",
        message: "シナリオ構成を中断しました。",
      });
    if (!this.consume(units))
      throw new ScenarioStop("budget-exceeded", {
        code: "SCENARIO_WORK_BUDGET_EXCEEDED",
        message: "シナリオ構成の処理予算に達しました。",
        context: { workUnits: this.metrics.workUnits },
      });
  };
  scenarioAttempt() {
    this.tick();
    if (this.metrics.attempts >= SCENARIO_LIMITS.attempts)
      throw new ScenarioStop(
        "budget-exceeded",
        scenarioIssue(
          "SCENARIO_ATTEMPT_LIMIT",
          "シナリオ候補の試行上限に達しました。",
          { retryRecommendation: "retry-scenario" },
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
      throw new ScenarioStop("budget-exceeded", {
        code: "SCENARIO_BACKTRACK_LIMIT",
        message: "シナリオ探索の巻き戻し上限に達しました。",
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
    issue: ScenarioIssue,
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
    if (this.diagnostics.length >= SCENARIO_LIMITS.diagnostics) {
      this.metrics.suppressedDiagnostics++;
      if (!terminal) return;
      this.diagnostics.pop();
    }
    this.seen.add(key);
    this.diagnostics.push({
      ...issue,
      severity,
      state,
      stage: "scenario-generation",
      category: "condition",
    });
  }
}
export const scenarioIssue = (
  code: string,
  message: string,
  context?: Record<string, string | number>,
): ScenarioIssue => ({ code, message, ...(context ? { context } : {}) });
