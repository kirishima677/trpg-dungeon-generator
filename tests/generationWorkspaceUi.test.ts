import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import { test, after } from "node:test";
import { JSDOM } from "jsdom";
const dom = new JSDOM('<div id="root"></div>', {
  url: "http://localhost/?generation=1",
});
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  IS_REACT_ACT_ENVIRONMENT: true,
});
class Channel {
  onmessage: unknown;
  close() {}
  postMessage() {}
}
Object.assign(globalThis, { BroadcastChannel: Channel });
const { act, createElement } = await import("react"),
  { createRoot } = await import("react-dom/client");
const { GenerationWorkspace } = await import(
  "../src/components/generation/workspace/GenerationWorkspace"
);
const { GenerationPreviewPanel } = await import(
  "../src/components/generation/workspace/GenerationPreviewPanel"
);
const { createGenerationWorkspace } = await import(
  "../src/generation/workspace/store"
);
const { buildGenerationPreview, defaultPreviewLayers } = await import(
  "../src/generation/workspace/preview"
);
const { integratedFixture } = await import(
  "./fixtures/integratedGenerationFixture"
);
const { db } = await import("../src/db");
const { useDungeonStore } = await import("../src/store/dungeonStore");
const fixture = integratedFixture("castle", "ui");
const doc = dom.window.document;
after(async () => {
  await db.delete();
  dom.window.close();
});
function button(text: string) {
  const b = [...doc.querySelectorAll("button")].find(
    (b) => b.textContent === text,
  );
  assert.ok(b, text);
  return b;
}
async function click(text: string) {
  await act(async () => {
    button(text).click();
  });
}
async function setValue(label: string, value: string) {
  const field = doc.querySelector(
    `[aria-label="${label}"]`,
  ) as HTMLInputElement;
  assert.ok(field, label);
  const prototype =
    field.tagName === "SELECT"
      ? dom.window.HTMLSelectElement.prototype
      : dom.window.HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(
      field,
      value,
    );
    field.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    field.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  });
}
const timings = { startupMs: 1, workerMs: 2, hydrateMs: 3, totalMs: 6 };
test("Player projection removes private room labels, IDs, factions, entity counts, secret links and annotations", async () => {
  const { candidate } = await fixture,
    copy = structuredClone(candidate);
  copy.document.name = "PRIVATE_DOCUMENT";
  copy.document.rooms[0].information.name = "PRIVATE_ROOM";
  copy.document.rooms[0].information.number = "PRIVATE_NUMBER";
  copy.scenarioDocuments.gmMarkdown = "PRIVATE_MARKDOWN";
  const layers = Object.fromEntries(
    Object.keys(defaultPreviewLayers()).map((k) => [k, true]),
  ) as ReturnType<typeof defaultPreviewLayers>;
  const model = buildGenerationPreview(copy, "player", layers),
    serialized = JSON.stringify(model);
  for (const needle of [
    "PRIVATE_",
    copy.document.id,
    ...copy.document.factions.map((f) => f.factionSnapshot.name),
  ])
    assert.ok(!serialized.includes(needle), needle);
  assert.equal(model.ports.length, 0);
  assert.equal(model.frontiers.length, 0);
  assert.ok(
    model.rooms.every(
      (r) => r.markers.length === 0 && r.filterTags.length === 0,
    ),
  );
  assert.ok(!model.svg.includes('stroke-dasharray="6 4"'));
  const gm = buildGenerationPreview(copy, "gm", layers);
  assert.ok(gm.svg.includes("PRIVATE_ROOM"));
  assert.ok(gm.ports.length > 0);
});
test("full display switches to Player without private counts, inspectors, settings, report or GM exports in DOM", async () => {
  const { candidate, input } = await fixture,
    c = createGenerationWorkspace({
      readerFactory: (profile) => ({
        read: async () => ({ ...input, profile }),
      }),
      repository: { createGenerated: async () => "created" },
    }),
    before = useDungeonStore.getState();
  c.store.setState({
    entries: [{ candidate, revision: 0, timings }],
    name: candidate.document.name,
    status: "succeeded",
  });
  const root = createRoot(doc.getElementById("root")!);
  await act(async () => {
    root.render(createElement(GenerationWorkspace, { controller: c }));
    await new Promise((r) => setTimeout(r, 20));
  });
  assert.ok(doc.querySelector('[aria-label="生成レポート"]'));
  assert.ok(doc.querySelector('[aria-label="生成候補の詳細"]'));
  assert.ok(doc.querySelector('[aria-label="生成設定"]'));
  await click("Player表示");
  assert.equal(doc.querySelector('[aria-label="生成レポート"]'), null);
  assert.equal(doc.querySelector('[aria-label="生成候補の詳細"]'), null);
  assert.equal(doc.querySelector('[aria-label="生成設定"]'), null);
  assert.ok(!doc.body.innerHTML.includes(candidate.recipe.seed));
  for (const f of candidate.document.factions)
    assert.ok(!doc.body.innerHTML.includes(f.factionSnapshot.name));
  assert.ok(!doc.body.textContent!.includes("Entity"));
  assert.ok(!doc.body.textContent!.includes("Recipe"));
  assert.ok(!doc.body.textContent!.includes("GM専用"));
  assert.ok(doc.body.textContent!.includes("Player用 SVGを出力"));
  await click("GM表示");
  assert.ok(doc.querySelector('[aria-label="生成レポート"]'));
  assert.equal(useDungeonStore.getState(), before);
  await act(() => root.unmount());
  c.actions.dispose();
});
test("Basic and Advanced controls share one form, preserve edits and never save the selected Profile automatically", async () => {
  const { input } = await fixture,
    c = createGenerationWorkspace({
      readerFactory: (profile) => ({
        read: async () => ({ ...input, profile }),
      }),
      repository: { createGenerated: async () => "created" },
    }),
    root = createRoot(doc.getElementById("root")!);
  await act(async () => {
    root.render(createElement(GenerationWorkspace, { controller: c }));
    await new Promise((r) => setTimeout(r, 20));
  });
  await setValue("最小部屋数", "7");
  await click("詳細設定");
  assert.equal(
    (doc.querySelector('[aria-label="最小部屋数"]') as HTMLInputElement).value,
    "7",
  );
  await setValue("最大部屋数", "9");
  await setValue("設定の分類", "placement");
  await setValue("部屋の間隔（セル）", "3");
  await click("基本設定");
  assert.equal(
    (doc.querySelector('[aria-label="最大部屋数"]') as HTMLInputElement).value,
    "9",
  );
  await click("詳細設定");
  assert.equal(
    (doc.querySelector('[aria-label="部屋の間隔（セル）"]') as HTMLInputElement)
      .value,
    "3",
  );
  assert.equal(c.store.getState().baseline.scale.roomCount.min, 5);
  assert.equal(await db.generationProfiles.count(), 0);
  await act(() => root.unmount());
  c.actions.dispose();
});
test("map and list selection are linked; filters and safe Markdown preview stay read-only", async () => {
  const { candidate } = await fixture,
    root = createRoot(doc.getElementById("root")!);
  await act(() =>
    root.render(
      createElement(GenerationPreviewPanel, { candidate, audience: "gm" }),
    ),
  );
  const paths = doc.querySelectorAll("[data-room]");
  assert.ok(doc.querySelector('[aria-label="生成候補の詳細"]')!.textContent!.includes("マップまたは部屋一覧から部屋を選択してください。"));
  assert.equal(paths.length, candidate.document.rooms.length);
  await act(() => {
    paths[0].dispatchEvent(
      new dom.window.MouseEvent("click", { bubbles: true }),
    );
  });
  assert.equal(paths[0].getAttribute("aria-pressed"), "true");
  await click("Entity");
  await click("全部屋に戻す");
  assert.ok(doc.querySelector('[aria-label="生成候補の詳細"]')!.textContent!.includes("全部屋"));
  await click("部屋");
  await act(() => { paths[0].dispatchEvent(new dom.window.MouseEvent("click", {bubbles:true})); });
  assert.ok(
    doc
      .querySelector('[aria-label="生成候補の詳細"]')!
      .textContent!.includes(candidate.document.rooms[0].information.number),
  );
  await setValue("部屋フィルター", "encounter");
  await click("GMシナリオ");
  assert.ok(doc.querySelector(".generation-markdown"));
  assert.equal(doc.querySelector("textarea"), null);
  assert.equal(doc.querySelector("script,img,iframe"), null);
  await act(() => root.unmount());
});
test("StrictMode creates no automatic job and closing a running workspace terminates its one Worker", async () => {
  const { StrictMode } = await import("react"),
    { GenerationWorkspaceWindow } = await import(
      "../src/components/generation/workspace/GenerationWorkspace"
    ),
    { FakeGenerationWorker } = await import("./fixtures/fakeGenerationWorker");
  const previousWorker = globalThis.Worker,
    workers: InstanceType<typeof FakeGenerationWorker>[] = [];
  Object.assign(globalThis, {
    Worker: class extends FakeGenerationWorker {
      constructor() {
        super();
        workers.push(this);
        queueMicrotask(() => this.ready());
      }
    },
  });
  const root = createRoot(doc.getElementById("root")!);
  try {
    await act(async () => {
      root.render(
        createElement(
          StrictMode,
          null,
          createElement(GenerationWorkspaceWindow),
        ),
      );
      await new Promise((r) => setTimeout(r, 20));
    });
    assert.equal(workers.length, 0);
    await click("設定を確認・最新素材でRecipe作成");
    for (let i = 0; i < 100 && button("生成開始").disabled; i++)
      await act(async () => {
        await new Promise((r) => setTimeout(r, 2));
      });
    assert.equal(button("生成開始").disabled, false);
    await click("生成開始");
    assert.equal(workers.length, 1);
    assert.equal(workers[0].sent.length, 1);
    await act(() => root.unmount());
    assert.equal(workers[0].terminated, 1);
    assert.equal(workers[0].count(), 0);
  } finally {
    Object.assign(globalThis, { Worker: previousWorker });
  }
});

test("progress-only writes keep the settings subscription idle and still update the Work indicator", async () => {
  const { input } = await fixture;
  const { Profiler } = await import("react");
  const { GenerationSettings } = await import(
    "../src/components/generation/workspace/GenerationSettings"
  );
  const c = createGenerationWorkspace({
    readerFactory: (profile) => ({
      read: async () => ({ ...input, profile }),
    }),
    repository: { createGenerated: async () => "created" },
  });
  const root = createRoot(doc.getElementById("root")!);
  let settingsCommits = 0;
  try {
    await act(async () => {
      root.render(createElement(Profiler, {
        id: "settings-only",
        onRender: () => { settingsCommits++; },
      }, createElement(GenerationSettings, { controller: c })));
    });
    const beforeEdit = settingsCommits;
    await act(async () => { c.actions.edit({ seed: "progress-scope" }); });
    assert.ok(settingsCommits > beforeEdit);
    const before = settingsCommits;
    for (const workUnits of [10, 20, 30]) {
      await act(async () => {
        c.store.setState({
          progress: {
            stage: "graph",
            phase: "started",
            attemptPath: { composition: 0, graph: 0, placement: 0, routing: 0, faction: 0, "encounter-entity": 0, scenario: 0 },
            workUnits,
            totalWorkBudget: 100,
            successfulStages: 0,
          },
        });
      });
    }
    assert.equal(settingsCommits - before, 0);
    await act(async () => { root.render(createElement(GenerationWorkspace, { controller: c })); });
    const meter = doc.querySelector("progress");
    assert.ok(meter);
    assert.equal(meter.value, 30);
    await act(async () => {
      c.store.setState(state => ({
        progress: state.progress && { ...state.progress, workUnits: 40 },
      }));
    });
    assert.equal(meter.value, 40);
    await act(async () => { c.store.setState({ progress: null }); });
    assert.equal(doc.querySelector("progress"), null);
  } finally {
    await act(async () => { root.unmount(); });
    c.actions.dispose();
  }
});
