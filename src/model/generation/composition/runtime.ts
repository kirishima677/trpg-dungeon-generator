import type { GenerationContext } from "../context";
import type { GenerationDiagnostic } from "../preflight";
import type {
  CompositionFailureStatus,
  CompositionIssue,
  RoomCompositionMetrics,
  RoomCompositionOptions,
} from "./types";
import { COMPOSITION_LIMITS } from "./types";
import type { RandomSource } from "../../random";
export class CompositionStop extends Error {
  readonly status: CompositionFailureStatus;
  readonly issue: CompositionIssue;
  constructor(status: CompositionFailureStatus, issue: CompositionIssue) {
    super(issue.message);
    this.status = status;
    this.issue = issue;
  }
}
export class CompositionRun {
  readonly metrics: RoomCompositionMetrics = {
    attempts: 0,
    searchNodes: 0,
    candidateEvaluations: 0,
    pieceVariantEvaluations: 0,
    dependencyExpansions: 0,
    potentialEdgeEvaluations: 0,
    backtrackSteps: 0,
    prunedBranches: 0,
    memoHits: 0,
    workUnits: 0,
    randomWords: 0,
    roomCountRandomWords: 0,
    maximumCandidates: 0,
    suppressedDiagnostics: 0,
  };
  readonly diagnostics: GenerationDiagnostic[] = [];
  private readonly seen = new Set<string>();
  readonly context: GenerationContext;
  readonly options: RoomCompositionOptions;
  constructor(
    context: GenerationContext,
    options: RoomCompositionOptions = {},
  ) {
    this.context = context;
    this.options = options;
  }
  tick(units = 1) {
    if (this.options.signal?.aborted)
      throw new CompositionStop("cancelled", {
        code: "COMPOSITION_CANCELLED",
        message: "部屋構成の生成を中断しました。",
      });
    if (
      units >
        this.context.settings.limits.maxTotalWorkUnits -
          this.metrics.workUnits ||
      (this.options.budget && !this.options.budget.consume(units))
    )
      throw new CompositionStop("budget-exceeded", {
        code: "COMPOSITION_WORK_BUDGET_EXCEEDED",
        message: "部屋構成の処理予算に達しました。",
        context: { workUnits: this.metrics.workUnits },
      });
    this.metrics.workUnits += units;
  }
  backtrack() {
    this.tick();
    if (
      this.metrics.backtrackSteps >=
      this.context.settings.limits.maxBacktrackSteps
    )
      throw new CompositionStop("budget-exceeded", {
        code: "COMPOSITION_BACKTRACK_LIMIT",
        message: "部屋構成の巻き戻し回数上限に達しました。",
      });
    this.metrics.backtrackSteps++;
  }
  report(
    issue: CompositionIssue,
    severity: GenerationDiagnostic["severity"] = "warning",
    terminal = false,
    state: GenerationDiagnostic["state"] = "NOT_EVALUATED",
  ) {
    const identity = JSON.stringify([issue.code, issue.context ?? {}]);
    if (this.seen.has(identity)) {
      if (terminal) {
        const existing = this.diagnostics.find(
          (d) => JSON.stringify([d.code, d.context ?? {}]) === identity,
        );
        if (existing) Object.assign(existing, { severity, state });
      }
      return;
    }
    if (this.diagnostics.length >= COMPOSITION_LIMITS.diagnostics) {
      this.metrics.suppressedDiagnostics++;
      if (!terminal) return;
      this.diagnostics.pop();
    }
    this.seen.add(identity);
    this.diagnostics.push({
      ...issue,
      severity,
      state,
      stage: "room-composition",
      category: "condition",
    });
  }
  random(rng: RandomSource, roomCount = false): RandomSource {
    return {
      nextUint32: () => {
        this.tick();
        this.metrics.randomWords++;
        if (roomCount) this.metrics.roomCountRandomWords++;
        return rng.nextUint32();
      },
    };
  }
}
