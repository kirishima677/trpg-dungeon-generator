import type { GenerationRecipe } from "../../model/generation/recipe";
import type { GeneratedCandidateResult } from "../../application/generation/generationService";
import { canonicalSerialize } from "../../model/generation/canonical";
import type { GenerationProgressEvent } from "../../model/generation/integrated/types";
import {
  object,
  exact,
  integer,
  text,
  stage,
  status,
  attempt,
  assertJobId,
  assertGenerationReport,
} from "../../application/generation/transferValidation";
export const WORKER_PROTOCOL = "dungeon-generation-worker-v1";
export interface WorkerPhaseTimings {
  recipeMs: number;
  contextMs: number;
  generationMs: number;
  assemblyMs: number;
}
export type StartMessage = {
  version: typeof WORKER_PROTOCOL;
  type: "start";
  jobId: string;
  recipe: GenerationRecipe;
};
export type WorkerMessage = { version: typeof WORKER_PROTOCOL } & (
  | { type: "ready" }
  | { type: "progress"; jobId: string; progress: GenerationProgressEvent }
  | {
      type: "result";
      jobId: string;
      result: GeneratedCandidateResult;
      elapsedMs: number;
      phases?: WorkerPhaseTimings;
    }
  | { type: "error"; jobId: string; code: string; message: string }
);
export function assertProgress(
  value: unknown,
): asserts value is GenerationProgressEvent {
  const r = object(value);
  exact(r, [
    "stage",
    "phase",
    "attemptPath",
    "workUnits",
    "totalWorkBudget",
    "successfulStages",
    ...(r.messageCode === undefined ? [] : ["messageCode"]),
  ]);
  stage(r.stage);
  if (
    ![
      "started",
      "progress",
      "succeeded",
      "failed",
      "retrying",
      "cancelled",
    ].includes(r.phase as string)
  )
    throw new Error("進捗状態が不正です。");
  attempt(r.attemptPath);
  integer(r.workUnits);
  integer(r.totalWorkBudget);
  integer(r.successfulStages, 10);
  if (Number(r.workUnits) > Number(r.totalWorkBudget))
    throw new Error("進捗のWorkが上限を超えています。");
  if (r.messageCode !== undefined) text(r.messageCode, 200);
}
export function parseWorkerMessage(value: unknown): WorkerMessage {
  const r = object(value);
  if (r.version !== WORKER_PROTOCOL)
    throw new Error("Worker通信の版が一致しません。");
  if (r.type === "ready") {
    exact(r, ["version", "type"]);
    return r as WorkerMessage;
  }
  assertJobId(r.jobId);
  if (r.type === "progress") {
    exact(r, ["version", "type", "jobId", "progress"]);
    assertProgress(r.progress);
  } else if (r.type === "error") {
    exact(r, ["version", "type", "jobId", "code", "message"]);
    text(r.code, 200);
    text(r.message, 20000);
  } else if (r.type === "result") {
    exact(r, [
      "version",
      "type",
      "jobId",
      "result",
      "elapsedMs",
      ...(r.phases === undefined ? [] : ["phases"]),
    ]);
    if (
      typeof r.elapsedMs !== "number" ||
      !Number.isFinite(r.elapsedMs) ||
      r.elapsedMs < 0
    )
      throw new Error("Worker時間が不正です。");
    if (r.phases !== undefined) {
      const phases = object(r.phases);
      exact(phases, ["recipeMs", "contextMs", "generationMs", "assemblyMs"]);
      for (const v of Object.values(phases))
        if (
          typeof v !== "number" ||
          !Number.isFinite(v) ||
          v < 0 ||
          v > r.elapsedMs
        )
          throw new Error("Worker工程の時間が不正です。");
    }
    canonicalSerialize(r.result);
    const result = object(r.result);
    status(result.status);
    if (result.status === "success") {
      exact(result, ["status", "candidate"]);
      object(result.candidate);
    } else {
      exact(result, ["status", "report"]);
      assertGenerationReport(result.report);
      if (result.status !== result.report.status)
        throw new Error("結果の状態が一致しません。");
    }
  } else throw new Error("未対応のWorkerメッセージです。");
  return r as WorkerMessage;
}
