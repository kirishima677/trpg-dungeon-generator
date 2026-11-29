import type { GenerationContext } from "../context";
import type { GenerationWorkBudget } from "../workBudget";
import type { GenerationDiagnostic } from "../preflight";
import type { CompositionFailureStatus } from "../composition/types";
import type { RandomSource } from "../../random";
import type {
  CorridorGenerationOptions,
  CorridorGenerationMetrics,
  RoutingIssue,
} from "./types";
import { ROUTING_LIMITS } from "./types";
export class RoutingStop extends Error {
  readonly status: CompositionFailureStatus;
  readonly issue: RoutingIssue;
  constructor(status: CompositionFailureStatus, issue: RoutingIssue) {
    super(issue.message);
    this.status = status;
    this.issue = issue;
  }
}
export class RoutingRun {
  readonly context: GenerationContext;
  readonly options: CorridorGenerationOptions;
  readonly diagnostics: GenerationDiagnostic[] = [];
  private readonly seen = new Set<string>();
  readonly upstreamBudget: GenerationWorkBudget;
  readonly metrics: CorridorGenerationMetrics = {
    attempts: 0,
    searchNodes: 0,
    connectorPairEvaluations: 0,
    pathSearches: 0,
    aStarExpandedNodes: 0,
    neighborEvaluations: 0,
    priorityQueueOperations: 0,
    alternativePathsGenerated: 0,
    failedPathSearches: 0,
    limitedPathSearches: 0,
    rerouteCount: 0,
    releasedRouteCount: 0,
    connectorReassignments: 0,
    connectorMatchingEvaluations: 0,
    backtrackSteps: 0,
    floodFillVisitedCells: 0,
    networkRebuilds: 0,
    prunedBranches: 0,
    workUnits: 0,
    upstreamValidationUnits: 0,
    randomWords: 0,
    suppressedDiagnostics: 0,
  };
  constructor(
    context: GenerationContext,
    options: CorridorGenerationOptions = {},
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
      throw new RoutingStop("cancelled", {
        code: "ROUTING_CANCELLED",
        message: "通路生成を中断しました。",
      });
    if (!this.consume(units))
      throw new RoutingStop("budget-exceeded", {
        code: "ROUTING_WORK_BUDGET_EXCEEDED",
        message: "通路生成の処理予算に達しました。",
        context: { workUnits: this.metrics.workUnits },
      });
  };
  pathAttempt() {
    this.tick();
    if (
      this.metrics.pathSearches >=
      this.context.settings.limits.maxRoutingAttempts
    )
      throw new RoutingStop("search-exhausted", {
        code: "ROUTING_ATTEMPT_LIMIT",
        message: "個別通路探索の試行上限に達しました。",
        context: { retryRecommendation: "retry-routing" },
      });
    this.metrics.pathSearches++;
  }
  backtrack() {
    this.tick();
    if (
      this.metrics.backtrackSteps >=
      this.context.settings.limits.maxBacktrackSteps
    )
      throw new RoutingStop("budget-exceeded", {
        code: "ROUTING_BACKTRACK_LIMIT",
        message: "経路・割り当て探索の巻き戻し上限に達しました。",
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
    issue: RoutingIssue,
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
    if (this.diagnostics.length >= ROUTING_LIMITS.diagnostics) {
      this.metrics.suppressedDiagnostics++;
      if (!terminal) return;
      this.diagnostics.pop();
    }
    this.seen.add(key);
    this.diagnostics.push({
      ...issue,
      severity,
      state,
      stage: "corridor-generation",
      category: "condition",
    });
  }
}
export const routingIssue = (
  code: string,
  message: string,
  context?: Record<string, string | number>,
): RoutingIssue => ({ code, message, ...(context ? { context } : {}) });
