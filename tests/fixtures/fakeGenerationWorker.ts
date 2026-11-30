import type { WorkerPort } from "../../src/generation/worker/client";
import { WORKER_PROTOCOL } from "../../src/generation/worker/protocol";
export class FakeGenerationWorker implements WorkerPort {
  listeners = new Map<string, Set<(event: never) => void>>();
  terminated = 0;
  sent: any[] = [];
  postMessage(value: unknown) {
    this.sent.push(value);
  }
  addEventListener(type: string, listener: (event: never) => void) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(listener);
  }
  removeEventListener(type: string, listener: (event: never) => void) {
    this.listeners.get(type)?.delete(listener);
  }
  terminate() {
    this.terminated++;
  }
  emit(value: unknown) {
    for (const fn of this.listeners.get("message") ?? [])
      fn({ data: value } as never);
  }
  ready() {
    this.emit({ version: WORKER_PROTOCOL, type: "ready" });
  }
  count() {
    return [...this.listeners.values()].reduce((n, s) => n + s.size, 0);
  }
}
