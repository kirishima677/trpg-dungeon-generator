import type { GenerationRecipe } from "../../model/generation/recipe";
import type { GeneratedCandidateResult } from "../../application/generation/generationService";
import { restoreGeneratedDungeonCandidate } from "../../application/generation/generationService";
import type { GenerationProgressEvent } from "../../model/generation/integrated";
import { parseWorkerMessage, WORKER_PROTOCOL } from "./protocol";
import type { WorkerPhaseTimings } from "./protocol";
import { canonicalSerialize } from "../../model/generation/canonical";
export interface WorkerPort {
  postMessage(value: unknown): void;
  addEventListener(
    type: "message" | "error" | "messageerror",
    listener: (event: MessageEvent & ErrorEvent) => void,
  ): void;
  removeEventListener(
    type: "message" | "error" | "messageerror",
    listener: (event: MessageEvent & ErrorEvent) => void,
  ): void;
  terminate(): void;
}
export type WorkerFactory = () => WorkerPort;
export const browserWorkerFactory: WorkerFactory = () =>
  new Worker(new URL("./generation.worker.ts", import.meta.url), {
    type: "module",
  });
export class GenerationWorkerError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "GenerationWorkerError";
    this.code = code;
  }
}
export interface WorkerTimings {
  startupMs: number;
  workerMs: number;
  hydrateMs: number;
  totalMs: number;
  phases?: WorkerPhaseTimings;
  transportAndDispatchMs?: number;
}
export function runGenerationWorker(
  recipe: GenerationRecipe,
  options: {
    factory?: WorkerFactory;
    jobId?: string;
    startupTimeoutMs?: number;
    onRunning?: () => void;
    onProgress?: (p: GenerationProgressEvent) => void;
  } = {},
) {
  const jobId = options.jobId ?? crypto.randomUUID(),
    abort = new AbortController(),
    begin = performance.now();
  let port: WorkerPort | undefined,
    terminal = false,
    ready = false,
    receivingResult = false,
    startupMs = 0,
    timer: ReturnType<typeof setTimeout> | undefined;
  let rejectJob: (error: Error) => void = () => {};
  const detach = () => {
    if (timer) clearTimeout(timer);
    if (port) {
      for (const t of ["message", "error", "messageerror"] as const)
        port.removeEventListener(t, listeners[t]);
      port.terminate();
      port = undefined;
    }
  };
  const fail = (e: Error) => {
    if (terminal) return;
    terminal = true;
    abort.abort();
    detach();
    rejectJob(e);
  };
  const listeners = {
    message: (event: MessageEvent & ErrorEvent) => {
      void receive(event.data);
    },
    error: () =>
      fail(
        new GenerationWorkerError(
          "WORKER_LOAD_OR_RUNTIME_FAILED",
          "生成用Workerを読み込み・実行できませんでした。再実行できます。",
        ),
      ),
    messageerror: () =>
      fail(
        new GenerationWorkerError(
          "WORKER_MESSAGE_CLONE_FAILED",
          "Workerの結果を受け取れませんでした。",
        ),
      ),
  };
  let resolveJob: (value: {
    result: GeneratedCandidateResult;
    timings: WorkerTimings;
  }) => void = () => {};
  const promise = new Promise<{
    result: GeneratedCandidateResult;
    timings: WorkerTimings;
  }>((resolve, reject) => {
    resolveJob = resolve;
    rejectJob = reject;
  });
  async function receive(value: unknown) {
    if (terminal || receivingResult) return;
    try {
      // A delayed response for another job cannot affect this execution, even if malformed.
      if (
        value &&
        typeof value === "object" &&
        "jobId" in value &&
        value.jobId !== jobId
      )
        return;
      const message = parseWorkerMessage(value);
      if (message.type === "ready") {
        if (ready) throw new Error("Worker readyが重複しました。");
        ready = true;
        startupMs = performance.now() - begin;
        if (timer) clearTimeout(timer);
        port!.postMessage({
          version: WORKER_PROTOCOL,
          type: "start",
          jobId,
          recipe,
        });
        options.onRunning?.();
        return;
      }
      if (!ready) throw new Error("Worker起動前に応答を受信しました。");
      if (message.type === "progress") {
        options.onProgress?.(message.progress);
        return;
      }
      if (message.type === "error") {
        fail(new GenerationWorkerError(message.code, message.message));
        return;
      }
      // Stop CPU and detach immediately, but keep restoration cancellable until it finishes.
      receivingResult = true;
      detach();
      const hydration = performance.now();
      if (
        message.result.status === "success" &&
        canonicalSerialize(message.result.candidate.recipe) !==
          canonicalSerialize(recipe)
      )
        throw new Error("Workerの候補が開始時のRecipeと一致しません。");
      const result =
        message.result.status === "success"
          ? {
              status: "success" as const,
              candidate: await restoreGeneratedDungeonCandidate(
                message.result.candidate,
                abort.signal,
              ),
            }
          : message.result;
      if (terminal || abort.signal.aborted) return;
      terminal = true;
      const hydrateMs = performance.now() - hydration,
        totalMs = performance.now() - begin;
      resolveJob({
        result,
        timings: {
          startupMs,
          workerMs: message.elapsedMs,
          hydrateMs,
          totalMs,
          phases: message.phases,
          transportAndDispatchMs: Math.max(
            0,
            totalMs - startupMs - message.elapsedMs - hydrateMs,
          ),
        },
      });
    } catch (e) {
      fail(
        new GenerationWorkerError(
          "WORKER_PROTOCOL_OR_RESULT_INVALID",
          e instanceof Error ? e.message : "Workerの結果が不正です。",
        ),
      );
    }
  }
  try {
    port = (options.factory ?? browserWorkerFactory)();
    for (const type of ["message", "error", "messageerror"] as const)
      port.addEventListener(type, listeners[type]);
    timer = setTimeout(
      () =>
        fail(
          new GenerationWorkerError(
            "WORKER_START_TIMEOUT",
            "生成用Workerの起動が時間内に完了しませんでした。",
          ),
        ),
      options.startupTimeoutMs ?? 15000,
    );
  } catch (e) {
    fail(
      new GenerationWorkerError(
        "WORKER_UNAVAILABLE",
        e instanceof Error ? e.message : "この環境でWorkerを利用できません。",
      ),
    );
  }
  return {
    jobId,
    promise,
    cancel: () =>
      fail(
        new GenerationWorkerError(
          "WORKER_CANCELLED",
          "生成を中断しました。表示中の成功候補は保持しています。",
        ),
      ),
  };
}
