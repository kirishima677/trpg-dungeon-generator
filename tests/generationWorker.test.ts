import assert from "node:assert/strict";
import { test } from "node:test";
import { integratedFixture } from "./fixtures/integratedGenerationFixture";
import { runGenerationWorker } from "../src/generation/worker/client";
import { FakeGenerationWorker as FakeWorker } from "./fixtures/fakeGenerationWorker";
import {
  WORKER_PROTOCOL,
  parseWorkerMessage,
} from "../src/generation/worker/protocol";
import { realGenerationWorkerPort } from "./fixtures/generationWorkerPort";
import {
  restoreGeneratedDungeonCandidate,
  applyGeneratedDungeon,
  nameGeneratedDungeonCandidate,
} from "../src/application/generation/generationService";
import { canonicalSerialize } from "../src/model/generation/canonical";
import { assertGenerationReport } from "../src/application/generation/transferValidation";
const fixture = integratedFixture("empty", "worker");
test("real Worker executes the actual pipeline and reconstructs an immutable save capability", async () => {
  const { candidate } = await fixture,
    progress: unknown[] = [],
    job = runGenerationWorker(candidate.recipe, {
      factory: realGenerationWorkerPort,
      onProgress: (p) => progress.push(p),
    });
  const { result, timings } = await job.promise;
  assert.equal(result.status, "success", JSON.stringify(result));
  if (result.status !== "success") return;
  assert.equal(
    canonicalSerialize(result.candidate.plan),
    canonicalSerialize(candidate.plan),
  );
  assert.deepEqual(result.candidate.report, candidate.report);
  assert.deepEqual(
    result.candidate.scenarioDocuments,
    candidate.scenarioDocuments,
  );
  assert.ok(progress.length > 10);
  assert.ok(Object.isFrozen(result.candidate.document));
  assert.ok(
    timings.startupMs > 0 && timings.workerMs > 0 && timings.hydrateMs > 0,
  );
  let saves = 0;
  const repository = {
    createGenerated: async () => {
      saves++;
      return "created" as const;
    },
  };
  const renamed = nameGeneratedDungeonCandidate(
    result.candidate,
    "Workerから保存",
  );
  await Promise.all([
    applyGeneratedDungeon(renamed, repository),
    applyGeneratedDungeon(renamed, repository),
  ]);
  assert.equal(saves, 1);
  assert.equal(renamed.recipe, result.candidate.recipe);
});
test("transferred candidates reject tampered plans, documents, scenarios, reports and unknown properties", async () => {
  const { candidate } = await fixture;
  for (const modify of [
    (c: any) => c.plan.statistics.roomCount++,
    (c: any) => c.document.rooms[0].position.x++,
    (c: any) => (c.scenarioDocuments.playerMarkdown += "private"),
    (c: any) => c.report.budget.used++,
    (c: any) => (c.report.generatorVersion = "future"),
    (c: any) => (c.extra = true),
    (c: any) => (c.idMapping.rooms.extra = "foreign"),
  ]) {
    const changed = structuredClone(candidate);
    modify(changed);
    await assert.rejects(restoreGeneratedDungeonCandidate(changed));
  }
  await assert.rejects(
    restoreGeneratedDungeonCandidate(candidate, { aborted: true }),
  );
  assert.equal(
    (
      await applyGeneratedDungeon(structuredClone(candidate), {
        createGenerated: async () => "created",
      })
    ).status,
    "invalid-candidate",
  );
  assertGenerationReport(candidate.report);
});
test("cancel terminates Worker, detaches listeners, and rejects late responses", async () => {
  const { candidate } = await fixture,
    w = new FakeWorker();
  let progress = 0;
  const job = runGenerationWorker(candidate.recipe, {
    factory: () => w,
    onProgress: () => progress++,
  });
  w.ready();
  assert.equal(w.sent.length, 1);
  const rejected = assert.rejects(job.promise, { code: "WORKER_CANCELLED" });
  job.cancel();
  await rejected;
  w.emit({
    version: WORKER_PROTOCOL,
    type: "result",
    jobId: job.jobId,
    result: { status: "success", candidate },
    elapsedMs: 1,
  });
  assert.equal(w.terminated, 1);
  assert.equal(w.count(), 0);
  assert.equal(progress, 0);
});
test("startup timeout, runtime errors, invalid protocol and clone failures terminate cleanly", async () => {
  const { candidate } = await fixture;
  for (const kind of ["timeout", "error", "messageerror", "protocol"]) {
    const w = new FakeWorker(),
      job = runGenerationWorker(candidate.recipe, {
        factory: () => w,
        startupTimeoutMs: 5,
      });
    const rejected = assert.rejects(job.promise);
    if (kind === "protocol") w.emit({ version: "future", type: "ready" });
    else if (kind !== "timeout")
      for (const fn of w.listeners.get(kind) ?? []) fn({} as never);
    await rejected;
    assert.equal(w.terminated, 1);
    assert.equal(w.count(), 0);
  }
});
test("stale job messages are ignored; malformed progress and duplicate ready fail the active job", async () => {
  const { candidate } = await fixture;
  for (const message of [
    { version: WORKER_PROTOCOL, type: "ready" },
    {
      version: WORKER_PROTOCOL,
      type: "progress",
      progress: { stage: "routing", workUnits: -1 },
    },
  ]) {
    const w = new FakeWorker(),
      job = runGenerationWorker(candidate.recipe, { factory: () => w });
    w.ready();
    w.emit({ jobId: "old", version: "future" });
    assert.equal(w.terminated, 0);
    const rejected = assert.rejects(job.promise);
    w.emit({
      ...message,
      ...(message.type === "ready" ? {} : { jobId: job.jobId }),
    });
    await rejected;
    assert.equal(w.terminated, 1);
  }
  for (const value of [
    null,
    {},
    { version: WORKER_PROTOCOL, type: "ready", extra: true },
    {
      version: WORKER_PROTOCOL,
      type: "result",
      jobId: "valid",
      elapsedMs: Infinity,
      result: { status: "success" },
    },
  ])
    assert.throws(() => parseWorkerMessage(value));
});
test("real Worker cancellation immediately stops a synchronous generation and allows a fresh run", async () => {
  const { candidate } = await fixture,
    job = runGenerationWorker(candidate.recipe, {
      factory: realGenerationWorkerPort,
      onRunning: () => job.cancel(),
    });
  await assert.rejects(job.promise, { code: "WORKER_CANCELLED" });
  const next = await runGenerationWorker(candidate.recipe, {
    factory: realGenerationWorkerPort,
  }).promise;
  assert.equal(next.result.status, "success");
});
test("real Workers preserve nonrectangular geometry, secret links, factions and encounters across transfer", async () => {
  for (const sample of ["castle", "ruins"] as const) {
    const { candidate } = await integratedFixture(sample, `worker-${sample}`),
      { result } = await runGenerationWorker(candidate.recipe, {
        factory: realGenerationWorkerPort,
      }).promise;
    assert.equal(result.status, "success", JSON.stringify(result));
    if (result.status !== "success") continue;
    assert.deepEqual(result.candidate.plan, candidate.plan);
    assert.deepEqual(result.candidate.report, candidate.report);
    assert.deepEqual(
      result.candidate.scenarioDocuments,
      candidate.scenarioDocuments,
    );
  }
});
test("a real Worker domain failure remains a domain report instead of a Worker transport error", async () => {
  const { input } = await fixture;
  const { integratedContext } = await import(
    "./fixtures/integratedGenerationFixture"
  );
  input.profileSnapshot.limits.maxTotalWorkUnits = 1;
  const context = await integratedContext(input, "worker-budget");
  const { result } = await runGenerationWorker(context.recipe, {
    factory: realGenerationWorkerPort,
  }).promise;
  assert.equal(result.status, "budget-exceeded");
  if (result.status !== "success")
    assert.equal(result.report.status, "budget-exceeded");
});
test("a valid candidate for a different Recipe cannot be accepted as the active job result", async () => {
  const { candidate } = await fixture;
  const { createGenerationRecipe } = await import(
    "../src/model/generation/recipe"
  );
  const { generateDungeonCandidate } = await import(
    "../src/application/generation/generationService"
  );
  const other = await generateDungeonCandidate(
    await createGenerationRecipe(
      candidate.recipe.inputSnapshot,
      "different-seed",
    ),
  );
  assert.equal(other.status, "success");
  const worker = new FakeWorker(),
    job = runGenerationWorker(candidate.recipe, { factory: () => worker });
  worker.ready();
  const rejected = assert.rejects(job.promise, /Recipe/);
  worker.emit({
    version: WORKER_PROTOCOL,
    type: "result",
    jobId: job.jobId,
    result: other,
    elapsedMs: 1,
  });
  await rejected;
  assert.equal(worker.count(), 0);
  assert.equal(worker.terminated, 1);
});

test("cancellation after receiving a valid result still rejects while Main restores it", async () => {
  const { candidate } = await fixture;
  const worker = new FakeWorker();
  const job = runGenerationWorker(candidate.recipe, { factory: () => worker });
  worker.ready();
  const cancelled = assert.rejects(job.promise, { code: "WORKER_CANCELLED" });
  worker.emit({
    version: WORKER_PROTOCOL,
    type: "result",
    jobId: job.jobId,
    result: { status: "success", candidate: structuredClone(candidate) },
    elapsedMs: 1,
  });
  // The result reached restoration and the Worker has already detached.
  assert.equal(worker.terminated, 1);
  assert.equal(worker.count(), 0);
  job.cancel();
  await cancelled;
  assert.equal(worker.terminated, 1);
});
