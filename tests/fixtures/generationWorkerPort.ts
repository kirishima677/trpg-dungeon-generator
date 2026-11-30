import { Worker } from "node:worker_threads";
import type { WorkerPort } from "../../src/generation/worker/client";
export function realGenerationWorkerPort(): WorkerPort {
  const worker = new Worker(new URL("./generationWorker.mjs", import.meta.url));
  const listeners = new Map<unknown, (value: unknown) => void>();
  return {
    postMessage: (value) => worker.postMessage(value),
    terminate: () => {
      void worker.terminate();
    },
    addEventListener(type, listener) {
      const wrapped = (data: unknown) =>
        listener((type === "message" ? { data } : { error: data }) as never);
      listeners.set(listener, wrapped);
      worker.on(type, wrapped);
    },
    removeEventListener(type, listener) {
      const wrapped = listeners.get(listener);
      if (wrapped) worker.off(type, wrapped);
      listeners.delete(listener);
    },
  };
}
