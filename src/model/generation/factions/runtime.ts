import type { GenerationContext } from "../context";
import type { GenerationWorkBudget } from "../workBudget";
import type { GenerationDiagnostic } from "../preflight";
import type { CompositionFailureStatus } from "../composition/types";
import type { RandomSource } from "../../random";
import type {
  FactionGenerationOptions,
  FactionGenerationMetrics,
  FactionIssue,
} from "./types";
import { FACTION_LIMITS } from "./types";
export class FactionStop extends Error {
  readonly status: CompositionFailureStatus;
  readonly issue: FactionIssue;
  constructor(status: CompositionFailureStatus, issue: FactionIssue) {
    super(issue.message);
    this.status = status;
    this.issue = issue;
  }
}
export class FactionRun {
  readonly context: GenerationContext;
  readonly options: FactionGenerationOptions;
  readonly diagnostics: GenerationDiagnostic[] = [];
  private readonly seen = new Set<string>();
  readonly upstreamBudget: GenerationWorkBudget;
  readonly metrics: FactionGenerationMetrics = {
    attempts: 0,
    factionCandidateEvaluations: 0,
    factionSelectionAttempts: 0,
    eligibilityEvaluations: 0,
    seedCandidateEvaluations: 0,
    seedAssignmentAttempts: 0,
    matchingEvaluations: 0,
    graphVisitedVertices: 0,
    graphVisitedEdges: 0,
    expansionCandidates: 0,
    roomAssignmentAttempts: 0,
    territoryRepairs: 0,
    backtrackSteps: 0,
    prunedBranches: 0,
    workUnits: 0,
    upstreamValidationUnits: 0,
    randomWords: 0,
    suppressedDiagnostics: 0,
  };
  constructor(
    context: GenerationContext,
    options: FactionGenerationOptions = {},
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
      throw new FactionStop("cancelled", {
        code: "FACTION_CANCELLED",
        message: "勢力圏生成を中断しました。",
      });
    if (!this.consume(units))
      throw new FactionStop("budget-exceeded", {
        code: "FACTION_WORK_BUDGET_EXCEEDED",
        message: "勢力圏生成の処理予算に達しました。",
        context: { workUnits: this.metrics.workUnits },
      });
  };
  selectionAttempt() {
    this.tick();
    if (
      this.metrics.factionSelectionAttempts >=
      this.context.settings.limits.maxFactionAttempts
    )
      throw new FactionStop(
        "search-exhausted",
        factionIssue(
          "FACTION_ATTEMPT_LIMIT",
          "Faction集合の評価上限に達しました。",
          { retryRecommendation: "retry-faction" },
        ),
      );
    this.metrics.factionSelectionAttempts++;
  }
  backtrack() {
    this.tick();
    if (
      this.metrics.backtrackSteps >=
      this.context.settings.limits.maxBacktrackSteps
    )
      throw new FactionStop("budget-exceeded", {
        code: "FACTION_BACKTRACK_LIMIT",
        message: "勢力・割り当て探索の巻き戻し上限に達しました。",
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
    issue: FactionIssue,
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
    if (this.diagnostics.length >= FACTION_LIMITS.diagnostics) {
      this.metrics.suppressedDiagnostics++;
      if (!terminal) return;
      this.diagnostics.pop();
    }
    this.seen.add(key);
    this.diagnostics.push({
      ...issue,
      severity,
      state,
      stage: "faction-generation",
      category: "condition",
    });
  }
}
export const factionIssue = (
  code: string,
  message: string,
  context?: Record<string, string | number>,
): FactionIssue => ({ code, message, ...(context ? { context } : {}) });
