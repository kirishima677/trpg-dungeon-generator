import assert from "node:assert/strict";
import { test } from "node:test";
import { createGenerationWorkspace } from "../src/generation/workspace/store";
import { integratedFixture } from "./fixtures/integratedGenerationFixture";
import { FakeGenerationWorker } from "./fixtures/fakeGenerationWorker";
import { WORKER_PROTOCOL } from "../src/generation/worker/protocol";
import { buildRecipeExport } from "../src/model/generation/recipe";
import { useDungeonStore } from "../src/store/dungeonStore";
import { patchProfileForm } from "../src/generation/profileForm";
const fixtures = Promise.all([
  integratedFixture("empty", "store-first"),
  integratedFixture("empty", "store-second"),
  integratedFixture("empty", "store-third"),
]);
async function setup() {
  const [x] = await fixtures,
    workers: FakeGenerationWorker[] = [];
  let writes = 0,
    fail = false,
    open = false;
  const controller = createGenerationWorkspace({
    readerFactory: (profile) => ({
      read: async () => ({ ...x.input, profile }),
    }),
    repository: {
      createGenerated: async () => {
        writes++;
        if (fail) throw new Error("disk full");
        return "created";
      },
    },
    workerFactory: () => {
      const w = new FakeGenerationWorker();
      workers.push(w);
      return w;
    },
    openDocument: () => open,
  });
  return {
    ...controller,
    workers,
    setFail: (v: boolean) => {
      fail = v;
    },
    setOpen: (v: boolean) => {
      open = v;
    },
    writes: () => writes,
  };
}
async function succeed(c: Awaited<ReturnType<typeof setup>>, which = 0) {
  const [x] = await fixtures;
  const operation = c.actions.run(x.candidate.recipe),
    w = c.workers.at(-1)!;
  w.ready();
  w.emit({
    version: WORKER_PROTOCOL,
    type: "result",
    jobId: w.sent[0].jobId,
    result: { status: "success", candidate: (await fixtures)[which].candidate },
    elapsedMs: 1,
  });
  await operation;
  assert.equal(
    c.store.getState().status,
    "succeeded",
    c.store.getState().error,
  );
}
test("workspace isolates all editor state, keeps two candidates and synchronizes selected save/export data", async () => {
  const before = useDungeonStore.getState(),
    c = await setup();
  await succeed(c, 0);
  await succeed(c, 1);
  await succeed(c, 2);
  assert.equal(c.store.getState().entries.length, 2);
  assert.equal(c.store.getState().history.length, 3);
  c.actions.select(1);
  assert.equal(
    c.store.getState().entries[1].candidate.candidateId,
    (await fixtures)[1].candidate.candidateId,
  );
  assert.equal(useDungeonStore.getState(), before);
  c.actions.dispose();
  assert.equal(c.store.getState().entries.length, 0);
});
test("editing invalidates prepared recipe without mutating an existing candidate or persisted profile", async () => {
  const c = await setup(),
    [x] = await fixtures;
  c.actions.profile(x.context.recipe.inputSnapshot.profileSnapshot);
  await c.actions.prepare();
  assert.equal(c.store.getState().status, "ready");
  await succeed(c);
  const previous = c.store.getState().entries[0].candidate;
  c.actions.edit({
    form: patchProfileForm(c.store.getState().form, "scale.roomCount.min", "2"),
  });
  assert.notEqual(
    c.store.getState().revision,
    c.store.getState().preparedRevision,
  );
  assert.equal(c.store.getState().entries[0].candidate, previous);
  assert.equal(x.input.profileSnapshot.scale.roomCount.min, 1);
  c.actions.dispose();
});
test("stale asynchronous preflight never enables generation for a changed draft", async () => {
  const [x] = await fixtures;
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => {
    release = r;
  });
  const c = createGenerationWorkspace({
    repository: { createGenerated: async () => "created" },
    readerFactory: (profile) => ({
      read: async () => {
        await gate;
        return { ...x.input, profile };
      },
    }),
  });
  const waiting = c.actions.prepare();
  c.actions.edit({ seed: "changed" });
  release();
  await waiting;
  assert.equal(c.store.getState().status, "idle");
  assert.equal(c.store.getState().recipe, null);
  c.actions.dispose();
});
test("failed Worker, cancellation and late replies retain success and permit retry", async () => {
  const c = await setup(),
    [x] = await fixtures;
  await succeed(c);
  const retained = c.store.getState().entries[0];
  const operation = c.actions.run(x.candidate.recipe),
    w = c.workers.at(-1)!;
  c.actions.cancel();
  await operation;
  assert.equal(c.store.getState().status, "cancelled");
  assert.equal(c.store.getState().entries[0], retained);
  assert.equal(w.terminated, 1);
  w.ready();
  assert.equal(w.sent.length, 0);
  const failed = c.actions.run(x.candidate.recipe),
    w2 = c.workers.at(-1)!;
  w2.ready();
  w2.emit({ version: "invalid" });
  await failed;
  assert.equal(c.store.getState().status, "failed");
  assert.equal(c.store.getState().entries[0], retained);
  await succeed(c, 1);
  c.actions.dispose();
});
test("imports do not execute or save and incompatible versions stay inspectable", async () => {
  const c = await setup(),
    [x] = await fixtures,
    baseline = c.store.getState().baseline;
  await c.actions.importRecipe(
    JSON.stringify(await buildRecipeExport(x.candidate.recipe)),
  );
  assert.equal(c.store.getState().status, "ready");
  assert.equal(c.workers.length, 0);
  assert.equal(c.writes(), 0);
  assert.equal(c.store.getState().baseline, baseline);
  const recipe = structuredClone(x.candidate.recipe);
  recipe.generatorVersion = "future";
  await c.actions.importRecipe(JSON.stringify(await buildRecipeExport(recipe)));
  assert.equal(c.store.getState().status, "failed");
  assert.equal(c.store.getState().recipe?.generatorVersion, "future");
  await c.actions.run();
  assert.equal(c.workers.length, 0);
  c.actions.dispose();
});
test("save failure retains candidate; duplicate clicks coalesce; navigation failure never reverses save", async () => {
  const c = await setup();
  await succeed(c);
  c.actions.setName("独立した保存名");
  c.setFail(true);
  await c.actions.save();
  assert.equal(c.store.getState().status, "succeeded");
  assert.match(c.store.getState().error, /disk full/);
  assert.equal(
    c.store.getState().entries[0].candidate.document.name,
    "独立した保存名",
  );
  c.setFail(false);
  await Promise.all([c.actions.save(), c.actions.save()]);
  assert.equal(c.writes(), 2);
  assert.equal(c.store.getState().status, "applied");
  c.actions.open();
  assert.match(c.store.getState().navigationError, /保存済み/);
  await c.actions.save();
  assert.equal(c.writes(), 2);
  c.setOpen(true);
  c.actions.open();
  assert.equal(c.store.getState().navigationError, "");
  c.actions.dispose();
});
test("one job at a time, disposal drops all heavyweight state and ignores pending results", async () => {
  const c = await setup(),
    [x] = await fixtures;
  const first = c.actions.run(x.candidate.recipe);
  await c.actions.run(x.candidate.recipe);
  assert.equal(c.workers.length, 1);
  c.actions.dispose();
  await first;
  assert.equal(c.workers[0].terminated, 1);
  assert.equal(c.store.getState().entries.length, 0);
  await c.actions.run(x.candidate.recipe);
  assert.equal(c.workers.length, 1);
});
test("repeated completed jobs retain only two full candidates and twenty lightweight history rows", async () => {
  const c = await setup();
  for (let i = 0; i < 22; i++) await succeed(c, i % 3);
  const state = c.store.getState();
  assert.equal(state.entries.length, 2);
  assert.equal(state.history.length, 20);
  assert.ok(
    state.history.every(
      (h) => !("candidate" in h) && !("recipe" in h) && !("plan" in h),
    ),
  );
  assert.ok(c.workers.every((w) => w.terminated === 1 && w.count() === 0));
  c.actions.dispose();
});
function holdRecipe() {
  let resolve!: (text: string) => void;
  const promise = new Promise<string>((finish) => {
    resolve = finish;
  });
  return { promise, resolve };
}

test("cancels a delayed Recipe read, ignores its late reply and preserves the edited draft and candidate", async () => {
  const c = await setup(), [x] = await fixtures;
  await succeed(c);
  c.actions.edit({ seed: "unsaved-user-seed" });
  const { entries, form, revision } = c.store.getState();
  const first = holdRecipe();
  let signal: AbortSignal | undefined;
  const loading = c.actions.importRecipe((s) => {
    signal = s;
    return first.promise;
  });
  assert.equal(c.store.getState().status, "preparing");
  await c.actions.prepare();
  await c.actions.importRecipe("unexpected competing import");
  assert.equal(c.store.getState().status, "preparing");
  c.actions.cancel();
  assert.equal(signal?.aborted, true);
  assert.equal(c.store.getState().status, "cancelled");
  const text = JSON.stringify(await buildRecipeExport(x.candidate.recipe));
  await c.actions.importRecipe(async () => text);
  const after = c.store.getState();
  assert.equal(after.status, "ready");
  first.resolve("obsolete invalid reply");
  await loading;
  assert.equal(c.store.getState(), after);
  assert.equal(after.form, form);
  assert.equal(after.revision, revision);
  assert.equal(after.seed, "unsaved-user-seed");
  assert.equal(after.entries, entries);
  assert.equal(c.workers.length, 1);
  assert.equal(c.writes(), 0);

  const second = holdRecipe();
  const disposing = c.actions.importRecipe((s) => {
    signal = s;
    return second.promise;
  });
  c.actions.dispose();
  const disposed = c.store.getState();
  assert.equal(signal?.aborted, true);
  second.resolve(text);
  await disposing;
  assert.equal(c.store.getState(), disposed);
});
