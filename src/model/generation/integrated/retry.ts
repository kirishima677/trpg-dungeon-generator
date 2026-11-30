import { GENERATION_STAGES } from "./types";
import type {
  GeneratorStage,
  GenerationAttemptPath,
  StageAdapterResult,
} from "./types";
/** Versioned orchestration limits, distinct from each generator's internal search/restart limits. */
export interface PipelinePolicy {
  id: string;
  maxInvocations: number;
  starts: Record<GeneratorStage, number>;
  localBudgets: boolean;
  retryMode: "none" | "routing" | "placement" | "hierarchical";
  routingShare?: number;
}
export const DEFAULT_PIPELINE_POLICY: Readonly<PipelinePolicy> = Object.freeze({
  id: "integrated-retry-v1",
  maxInvocations: 48,
  starts: Object.freeze({
    composition: 2,
    graph: 2,
    placement: 3,
    routing: 2,
    faction: 2,
    "encounter-entity": 2,
    scenario: 2,
  }),
  localBudgets: true,
  retryMode: "hierarchical",
});
export function retryTarget(
  failed: GeneratorStage,
  result: Exclude<StageAdapterResult, { status: "success" }>,
  path: GenerationAttemptPath,
  policy: PipelinePolicy,
): { target: GeneratorStage; reason: string } | undefined {
  if (
    ["invalid-input", "cancelled", "validation-failed"].includes(
      result.status,
    ) ||
    policy.retryMode === "none"
  )
    return;
  const i = GENERATION_STAGES.indexOf(failed);
  const available = (s: GeneratorStage) => path[s] + 1 < policy.starts[s];
  if (policy.retryMode === "routing")
    return failed === "routing" &&
      result.status !== "proven-impossible" &&
      available(failed)
      ? { target: failed, reason: "GENERATION_RETRY_ROUTING" }
      : undefined;
  if (policy.retryMode === "placement")
    return failed === "routing" && available("placement")
      ? { target: "placement", reason: "GENERATION_RETRY_PLACEMENT" }
      : undefined;
  const recommendation = result.diagnostics
    .map((d) => d.context?.retryRecommendation)
    .find((v) => typeof v === "string") as string | undefined;
  const map: Record<string, GeneratorStage> = {
    "retry-composition": "composition",
    "retry-graph": "graph",
    "retry-placement": "placement",
    "retry-routing": "routing",
    "retry-faction": "faction",
    "retry-encounter": "encounter-entity",
    "retry-encounter-entity": "encounter-entity",
    "retry-scenario": "scenario",
  };
  const suggested = recommendation ? map[recommendation] : undefined;
  if (
    suggested &&
    GENERATION_STAGES.indexOf(suggested) <= i &&
    available(suggested) &&
    !(suggested === failed && result.status === "proven-impossible")
  )
    return { target: suggested, reason: "GENERATION_RETRY_RECOMMENDATION" };
  // A local impossibility is relative to this input; changing its closest ancestor may still succeed.
  for (let p = result.status === "proven-impossible" ? i - 1 : i; p >= 0; p--) {
    const s = GENERATION_STAGES[p];
    if (available(s))
      return {
        target: s,
        reason:
          p === i ? "GENERATION_RETRY_STAGE" : "GENERATION_RETRY_UPSTREAM",
      };
  }
}
export function nextAttempt(
  path: GenerationAttemptPath,
  target: GeneratorStage,
): GenerationAttemptPath {
  const next = { ...path },
    i = GENERATION_STAGES.indexOf(target);
  next[target]++;
  for (const s of GENERATION_STAGES.slice(i + 1)) next[s] = 0;
  return next;
}
/** Reservation is not expenditure: unused local allocations remain available to later stages. */
export function validationReserve(total: number) {
  return Math.floor(total * 0.1);
}
export function assemblyReserve(total: number) {
  return Math.floor(total * 0.05);
}
export function stageAllocation(
  stage: GeneratorStage,
  total: number,
  remaining: number,
  attempt: number,
  policy: PipelinePolicy,
): number {
  if (!policy.localBudgets) return remaining;
  const final = validationReserve(total),
    downstream =
      GENERATION_STAGES.indexOf(stage) < 4 ? Math.floor(total * 0.1) : 0;
  const cap =
    stage === "routing"
      ? Math.floor(total * (policy.routingShare ?? 0.14) * (1 + attempt * 0.25))
      : stage === "placement"
        ? Math.floor(total * 0.2)
        : stage === "composition" || stage === "graph"
          ? Math.floor(total * 0.12)
          : remaining;
  return Math.max(0, Math.min(cap, remaining - final - downstream));
}
