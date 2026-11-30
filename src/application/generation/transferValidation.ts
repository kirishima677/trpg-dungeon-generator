import { canonicalSerialize } from "../../model/generation/canonical";
import {
  GENERATION_STAGES,
  INTEGRATED_GENERATION_VERSION,
  INTEGRATED_RETRY_VERSION,
  INTEGRATED_BUDGET_VERSION,
} from "../../model/generation/integrated/types";
import type { GenerationReport } from "../../model/generation/integrated/types";
export const INTEGRATED_STAGES = [
  ...GENERATION_STAGES,
  "integrated-validation",
  "document-assembly",
  "document-validation",
] as const;
export function object(value: unknown): Record<string, unknown> {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Object.prototype
  )
    throw new Error("Workerメッセージの形式が不正です。");
  return value as Record<string, unknown>;
}
export const exact = (r: Record<string, unknown>, keys: string[]) => {
  if (Object.keys(r).sort().join() !== keys.sort().join())
    throw new Error("Workerメッセージに不正な属性があります。");
};
export const integer = (v: unknown, max = 1_000_000_000) => {
  if (!Number.isSafeInteger(v) || Number(v) < 0 || Number(v) > max)
    throw new Error("Workerの数値が範囲外です。");
};
export const text = (v: unknown, max = 4096) => {
  if (typeof v !== "string" || v.length > max)
    throw new Error("Workerの文字列が不正です。");
};
export function assertJobId(v: unknown): asserts v is string {
  text(v, 128);
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(v as string))
    throw new Error("Job IDが不正です。");
}
export const stage = (v: unknown) => {
  if (typeof v !== "string" || !INTEGRATED_STAGES.includes(v as never))
    throw new Error("Workerの工程が不正です。");
};
const statuses = [
  "success",
  "invalid-input",
  "proven-impossible",
  "search-exhausted",
  "budget-exceeded",
  "cancelled",
  "validation-failed",
];
export const status = (v: unknown) => {
  if (!statuses.includes(v as string))
    throw new Error("Workerの状態が不正です。");
};
export function attempt(v: unknown) {
  const r = object(v);
  exact(r, [...GENERATION_STAGES]);
  Object.values(r).forEach((n) => integer(n, 1_000_000));
}
export function list(v: unknown, max: number): unknown[] {
  if (!Array.isArray(v) || v.length > max)
    throw new Error("Workerの配列が範囲外です。");
  return v;
}
export function assertGenerationReport(
  value: unknown,
): asserts value is GenerationReport {
  canonicalSerialize(value);
  const r = object(value);
  exact(r, [
    "audience",
    "generatorVersion",
    "retryVersion",
    "budgetVersion",
    "recipeIdentity",
    "status",
    "stages",
    "retries",
    "diagnostics",
    "budget",
    "checkpointReuseCount",
    "suppressedDiagnostics",
    "observerErrors",
  ]);
  if (
    r.audience !== "gm" ||
    r.generatorVersion !== INTEGRATED_GENERATION_VERSION ||
    r.retryVersion !== INTEGRATED_RETRY_VERSION ||
    r.budgetVersion !== INTEGRATED_BUDGET_VERSION
  )
    throw new Error("生成レポートの版が一致しません。");
  text(r.recipeIdentity, 128);
  status(r.status);
  const b = object(r.budget);
  exact(b, [
    "limit",
    "used",
    "remaining",
    "failedAttempts",
    "successfulAttempts",
    "control",
  ]);
  Object.values(b).forEach((n) => integer(n));
  if (
    Number(b.used) + Number(b.remaining) !== b.limit ||
    Number(b.failedAttempts) +
      Number(b.successfulAttempts) +
      Number(b.control) !==
      b.used
  )
    throw new Error("生成レポートのWorkが一致しません。");
  for (const k of [
    "checkpointReuseCount",
    "suppressedDiagnostics",
    "observerErrors",
  ])
    integer(r[k]);
  for (const v of list(r.stages, 4096)) {
    const s = object(v);
    exact(s, [
      "stage",
      "attemptPath",
      "inputIdentity",
      "status",
      "allocatedWorkUnits",
      "consumedWorkUnits",
      "diagnosticCodes",
      "reusedCheckpoints",
      ...(s.outputIdentity === undefined ? [] : ["outputIdentity"]),
    ]);
    stage(s.stage);
    attempt(s.attemptPath);
    status(s.status);
    text(s.inputIdentity, 128);
    if (s.outputIdentity !== undefined) text(s.outputIdentity, 128);
    integer(s.allocatedWorkUnits);
    integer(s.consumedWorkUnits);
    if (Number(s.consumedWorkUnits) > Number(s.allocatedWorkUnits))
      throw new Error("工程のWorkが範囲外です。");
    list(s.diagnosticCodes, 100).forEach((c) => text(c, 200));
    list(s.reusedCheckpoints, 7).forEach(stage);
  }
  for (const v of list(r.retries, 4096)) {
    const s = object(v);
    exact(s, [
      "failedStage",
      "retryStage",
      "previousAttempt",
      "nextAttempt",
      "reasonCode",
      "remainingWorkUnits",
      "invalidatedStages",
    ]);
    stage(s.failedStage);
    stage(s.retryStage);
    attempt(s.previousAttempt);
    attempt(s.nextAttempt);
    text(s.reasonCode, 200);
    integer(s.remainingWorkUnits);
    list(s.invalidatedStages, 7).forEach(stage);
  }
  for (const v of list(r.diagnostics, 100)) {
    const d = object(v);
    exact(d, [
      "code",
      "severity",
      "category",
      "message",
      "stage",
      "state",
      ...(d.context === undefined ? [] : ["context"]),
    ]);
    if (
      ![
        "structure",
        "reference",
        "condition",
        "material",
        "evaluation",
      ].includes(d.category as string) ||
      ![
        "input-preparation",
        "preflight",
        "room-composition",
        "dungeon-graph",
        "room-placement",
        "corridor-generation",
        "faction-generation",
        "encounter-entity-generation",
        "scenario-generation",
        "integrated-generation",
      ].includes(d.stage as string)
    )
      throw new Error("診断の分類が不正です。");
    if (
      !["error", "warning", "info"].includes(d.severity as string) ||
      ![
        "INVALID",
        "PROVEN_IMPOSSIBLE",
        "READY_FOR_SEARCH",
        "NOT_EVALUATED",
      ].includes(d.state as string)
    )
      throw new Error("診断の形式が不正です。");
    text(d.code, 200);
    text(d.message, 20000);
    text(d.stage, 100);
    if (d.context !== undefined) {
      const c = object(d.context);
      if (Object.keys(c).length > 50)
        throw new Error("診断の参照が多すぎます。");
      for (const v of Object.values(c))
        if (typeof v !== "string" && typeof v !== "number")
          throw new Error("診断の参照が不正です。");
    }
  }
}
