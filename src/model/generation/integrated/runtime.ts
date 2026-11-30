import { canonicalSerialize, deepFreeze } from "../canonical";
import { sha256 } from "../../random";
import {
  createGenerationWorkBudget,
  createGenerationWorkBudgetView,
} from "../workBudget";
import type { GenerationWorkBudget } from "../workBudget";
import type { GenerationContext } from "../context";
import type { GenerationDiagnostic } from "../preflight";
import {
  GENERATION_STAGES,
  INTEGRATED_GENERATION_VERSION,
  INTEGRATED_RETRY_VERSION,
  INTEGRATED_BUDGET_VERSION,
} from "./types";
import type {
  GenerationAttemptPath,
  GenerationStatus,
  GenerationReport,
  IntegratedGenerationOptions,
  IntegratedStage,
  GenerationProgressEvent,
} from "./types";
export const initialAttempts = (): GenerationAttemptPath =>
  Object.fromEntries(
    GENERATION_STAGES.map((s) => [s, 0]),
  ) as GenerationAttemptPath;
export const integratedDiagnostic = (
  code: string,
  message: string,
): GenerationDiagnostic => ({
  code,
  message,
  severity: "error",
  category: "evaluation",
  stage: "integrated-generation",
  state: "NOT_EVALUATED",
});
export class IntegratedStop extends Error {
  readonly status: Exclude<GenerationStatus, "success">;
  readonly code: string;
  constructor(
    status: Exclude<GenerationStatus, "success">,
    code: string,
    message: string,
  ) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export class IntegratedRun {
  readonly context: GenerationContext;
  readonly options: IntegratedGenerationOptions;
  readonly budget: GenerationWorkBudget;
  readonly report: GenerationReport;
  attempts = initialAttempts();
  successfulStages = 0;
  private notifying = false;
  private active?: IntegratedStage;
  private lastProgress = 0;
  constructor(
    context: GenerationContext,
    options: IntegratedGenerationOptions = {},
  ) {
    this.context = context;
    this.options = options;
    this.budget = options.budget
      ? createGenerationWorkBudgetView(
          options.budget,
          Math.min(
            context.settings.limits.maxTotalWorkUnits,
            options.budget.remaining,
          ),
        )
      : createGenerationWorkBudget(context.settings.limits.maxTotalWorkUnits);
    this.report = {
      audience: "gm",
      generatorVersion: INTEGRATED_GENERATION_VERSION,
      retryVersion: INTEGRATED_RETRY_VERSION,
      budgetVersion: INTEGRATED_BUDGET_VERSION,
      recipeIdentity: "",
      status: "invalid-input",
      stages: [],
      retries: [],
      diagnostics: [],
      budget: {
        limit: this.budget.limit,
        used: 0,
        remaining: this.budget.remaining,
        failedAttempts: 0,
        successfulAttempts: 0,
        control: 0,
      },
      checkpointReuseCount: 0,
      suppressedDiagnostics: 0,
      observerErrors: 0,
    };
  }
  check() {
    if (this.options.signal?.aborted)
      throw new IntegratedStop(
        "cancelled",
        "GENERATION_CANCELLED",
        "生成を中断しました。",
      );
  }
  tick(units = 1) {
    this.check();
    if (!this.budget.consume(units))
      throw new IntegratedStop(
        "budget-exceeded",
        "GENERATION_TOTAL_BUDGET_EXCEEDED",
        "全体処理予算に達しました。",
      );
  }
  view(limit: number): GenerationWorkBudget {
    const child = createGenerationWorkBudgetView(
      this.budget,
      Math.max(0, Math.floor(limit)),
    );
    // The branded child is passed to generators. Progress is notified at boundaries; no per-candidate observer overhead.
    return child;
  }
  notify(
    stage: IntegratedStage,
    phase: GenerationProgressEvent["phase"],
    messageCode?: string,
  ) {
    this.active = stage;
    this.lastProgress = this.budget.used;
    if (!this.options.onProgress || this.notifying) return;
    const event = deepFreeze({
      stage,
      phase,
      attemptPath: { ...this.attempts },
      workUnits: this.budget.used,
      totalWorkBudget: this.budget.limit,
      successfulStages: this.successfulStages,
      ...(messageCode ? { messageCode } : {}),
    });
    this.notifying = true;
    try {
      this.options.onProgress(event);
    } catch {
      this.report.observerErrors++;
    } finally {
      this.notifying = false;
    }
  }
  progress() {
    if (this.active && this.budget.used - this.lastProgress >= 2048)
      this.notify(this.active, "progress");
  }
  get currentStage() {
    return this.active;
  }
  diagnostic(value: GenerationDiagnostic, terminal = false) {
    if (this.report.diagnostics.length < 100)
      this.report.diagnostics.push(structuredClone(value));
    else {
      this.report.suppressedDiagnostics++;
      if (terminal) {
        this.report.diagnostics.pop();
        this.report.diagnostics.push(structuredClone(value));
      }
    }
  }
  finish(status: GenerationStatus) {
    this.report.status = status;
    const successes = this.report.stages
        .filter((s) => s.status === "success")
        .reduce((n, s) => n + s.consumedWorkUnits, 0),
      failures = this.report.stages
        .filter((s) => s.status !== "success")
        .reduce((n, s) => n + s.consumedWorkUnits, 0);
    this.report.budget = {
      limit: this.budget.limit,
      used: this.budget.used,
      remaining: this.budget.remaining,
      successfulAttempts: successes,
      failedAttempts: failures,
      control: this.budget.used - successes - failures,
    };
    return deepFreeze(this.report);
  }
}
export async function generationIdentity(
  value: unknown,
  tick: (units?: number) => void = () => {},
): Promise<string> {
  const text = canonicalSerialize(value);
  tick(1 + Math.ceil(text.length / 1024));
  return Array.from(await sha256(new TextEncoder().encode(text)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
