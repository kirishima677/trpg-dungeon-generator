/// <reference lib="webworker" />
import { createGenerationWorkerHandler } from "./handler";
import { WORKER_PROTOCOL } from "./protocol";
const handler = createGenerationWorkerHandler((message) =>
  self.postMessage(message),
);
self.addEventListener("message", (event) => {
  void handler(event.data);
});
self.postMessage({ version: WORKER_PROTOCOL, type: "ready" });
