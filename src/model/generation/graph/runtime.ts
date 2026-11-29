import type { GenerationContext } from "../context";
import type { GenerationDiagnostic } from "../preflight";
import type { GenerationWorkBudget } from "../workBudget";
import type { CompositionFailureStatus } from "../composition/types";
import type {
  DungeonGraphOptions,
  GraphGenerationMetrics,
  GraphIssue,
} from "./types";
import { GRAPH_LIMITS } from "./types";
import type { RandomSource } from "../../random";
export class GraphStop extends Error {
  readonly status: CompositionFailureStatus;
  readonly issue: GraphIssue;
  constructor(status: CompositionFailureStatus, issue: GraphIssue) {
    super(issue.message);
    this.status = status;
    this.issue = issue;
  }
}
export class GraphRun {
  readonly context: GenerationContext;
  readonly options: DungeonGraphOptions;
  readonly metrics: GraphGenerationMetrics = {
    attempts: 0,
    searchNodes: 0,
    potentialEdgeCount: 0,
    edgeEvaluations: 0,
    connectorMatchingEvaluations: 0,
    matchingCacheHits: 0,
    connectivityEvaluations: 0,
    backtrackSteps: 0,
    prunedBranches: 0,
    memoHits: 0,
    validGraphCount: 0,
    workUnits: 0,
    compositionValidationUnits: 0,
    randomWords: 0,
    suppressedDiagnostics: 0,
  };
  readonly diagnostics: GenerationDiagnostic[] = [];
  private readonly seen = new Set<string>();
  readonly compositionBudget: GenerationWorkBudget;
  constructor(context: GenerationContext, options: DungeonGraphOptions = {}) {
    this.context = context;
    this.options = options;
    const metrics = this.metrics;
    this.compositionBudget = {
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
      throw new GraphStop("cancelled", {
        code: "GRAPH_CANCELLED",
        message: "グラフ生成を中断しました。",
      });
    if (!this.consume(units))
      throw new GraphStop("budget-exceeded", {
        code: "GRAPH_WORK_BUDGET_EXCEEDED",
        message: "グラフの処理予算に達しました。",
        context: { workUnits: this.metrics.workUnits },
      });
  };
  backtrack() {
    this.tick();
    if (
      this.metrics.backtrackSteps >=
      this.context.settings.limits.maxBacktrackSteps
    )
      throw new GraphStop("budget-exceeded", {
        code: "GRAPH_BACKTRACK_LIMIT",
        message: "グラフ探索の巻き戻し上限に達しました。",
      });
    this.metrics.backtrackSteps++;
  }
  report(
    issue: GraphIssue,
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
    if (this.diagnostics.length >= GRAPH_LIMITS.diagnostics) {
      this.metrics.suppressedDiagnostics++;
      if (!terminal) return;
      this.diagnostics.pop();
    }
    this.seen.add(key);
    this.diagnostics.push({
      ...issue,
      severity,
      state,
      stage: "dungeon-graph",
      category: "condition",
    });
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
}
