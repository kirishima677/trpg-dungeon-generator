import { GENERATION_LIMITS } from '../profile';
import type { GenerationDiagnostic, Feasibility } from './types';

/** Owns diagnostic construction only; no search, random draws or budget changes. */
export function createPreflightReporter() {
  const diagnostics: GenerationDiagnostic[] = [];
  const report = (
    code: string,
    message: string,
    severity: GenerationDiagnostic["severity"] = "warning",
    state: Feasibility = "INVALID",
    context?: GenerationDiagnostic["context"],
  ) => {
    diagnostics.push({
      code,
      message,
      severity,
      state,
      stage: "preflight",
      category:
        state === "NOT_EVALUATED"
          ? "evaluation"
          : code.startsWith("MISSING")
            ? "reference"
            : "condition",
      ...(context ? { context } : {}),
    });
  };
  const impossible = (
    code: string,
    message: string,
    context?: GenerationDiagnostic["context"],
  ) => report(code, message, "error", "PROVEN_IMPOSSIBLE", context);
  const totalWeight = (
    values: readonly { weight: number }[],
    label: string,
  ) => {
    const total = values.reduce((n, v) => n + v.weight, 0);
    if (total > GENERATION_LIMITS.weight)
      report(
        "TOTAL_WEIGHT_OVERFLOW",
        `${label}の適格候補の合計重みが2^32を超えています。`,
        "error",
      );
    return total;
  };
  return { diagnostics, report, impossible, totalWeight };
}
export type PreflightReporter = ReturnType<typeof createPreflightReporter>;
