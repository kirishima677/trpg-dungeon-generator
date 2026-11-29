import type { GenerationContext } from "../context";
import type { GenerationWorkBudget } from "../workBudget";
import type { GenerationDiagnostic } from "../preflight";
import type { CompositionFailureStatus } from "../composition/types";
import type { RandomSource } from "../../random";
import type {
  RoomPlacementOptions,
  PlacementMetrics,
  PlacementIssue,
} from "./types";
import { PLACEMENT_LIMITS } from "./types";
export class PlacementStop extends Error {
  readonly status: CompositionFailureStatus;
  readonly issue: PlacementIssue;
  constructor(status: CompositionFailureStatus, issue: PlacementIssue) {
    super(issue.message);
    this.status = status;
    this.issue = issue;
  }
}
export class PlacementRun {
  readonly context: GenerationContext;
  readonly options: RoomPlacementOptions;
  readonly diagnostics: GenerationDiagnostic[] = [];
  private readonly seen = new Set<string>();
  readonly upstreamBudget: GenerationWorkBudget;
  readonly metrics: PlacementMetrics = {
    attempts: 0,
    searchNodes: 0,
    placementCandidateEvaluations: 0,
    pieceEvaluations: 0,
    rotationEvaluations: 0,
    coordinateEvaluations: 0,
    geometryPreparations: 0,
    collisionChecks: 0,
    clearanceChecks: 0,
    connectorChecks: 0,
    connectorMatchingEvaluations: 0,
    connectorPairEvaluations: 0,
    connectorAssignmentSearchNodes: 0,
    floodFillEvaluations: 0,
    floodFillVisitedCells: 0,
    backtrackSteps: 0,
    prunedBranches: 0,
    workUnits: 0,
    upstreamValidationUnits: 0,
    randomWords: 0,
    suppressedDiagnostics: 0,
  };
  constructor(context: GenerationContext, options: RoomPlacementOptions = {}) {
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
      throw new PlacementStop("cancelled", {
        code: "PLACEMENT_CANCELLED",
        message: "配置生成を中断しました。",
      });
    if (!this.consume(units))
      throw new PlacementStop("budget-exceeded", {
        code: "PLACEMENT_WORK_BUDGET_EXCEEDED",
        message: "配置の処理予算に達しました。",
        context: { workUnits: this.metrics.workUnits },
      });
  };
  candidate() {
    this.tick();
    if (
      this.metrics.placementCandidateEvaluations >=
      this.context.settings.limits.maxPlacementAttempts
    )
      throw new PlacementStop("search-exhausted", {
        code: "PLACEMENT_ATTEMPT_LIMIT",
        message: "配置候補の試行上限に達しました。",
        context: { retryRecommendation: "retry-placement" },
      });
    this.metrics.placementCandidateEvaluations++;
  }
  backtrack() {
    this.tick();
    if (
      this.metrics.backtrackSteps >=
      this.context.settings.limits.maxBacktrackSteps
    )
      throw new PlacementStop("budget-exceeded", {
        code: "PLACEMENT_BACKTRACK_LIMIT",
        message: "配置・割り当て探索の巻き戻し上限に達しました。",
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
    issue: PlacementIssue,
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
    if (this.diagnostics.length >= PLACEMENT_LIMITS.diagnostics) {
      this.metrics.suppressedDiagnostics++;
      if (!terminal) return;
      this.diagnostics.pop();
    }
    this.seen.add(key);
    this.diagnostics.push({
      ...issue,
      severity,
      state,
      stage: "room-placement",
      category: "condition",
    });
  }
}
export const placementIssue = (
  code: string,
  message: string,
  context?: Record<string, string | number>,
): PlacementIssue => ({ code, message, ...(context ? { context } : {}) });
