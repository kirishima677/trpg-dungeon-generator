import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { JSDOM } from "jsdom";
import {
  generationProfileFixture,
  generationSnapshotFixture,
} from "./fixtures/generationFixture";
import { buildProfileExport } from "../src/generation/profileJson";
import { createGenerationRecipe } from "../src/model/generation/recipe";
import {
  CONTENT_CHANNEL,
  CONTENT_LIBRARY_UPDATED,
} from "../src/content/contentEvents";
const dom = new JSDOM('<div id="root"></div>', {
  url: "http://localhost/?generationProfileEditor=1",
});
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  IS_REACT_ACT_ENVIRONMENT: true,
});
class Channel {
  static all = new Set<Channel>();
  onmessage: ((e: { data: unknown }) => void) | null = null;
  constructor(readonly name: string) {
    Channel.all.add(this);
  }
  postMessage(data: unknown) {
    for (const c of Channel.all)
      if (c !== this && c.name === this.name) c.onmessage?.({ data });
  }
  close() {
    Channel.all.delete(this);
  }
}
Object.assign(globalThis, { BroadcastChannel: Channel });
const { act, createElement } = await import("react"),
  { createRoot } = await import("react-dom/client");
const { GenerationProfileEditor } = await import(
  "../src/components/generation/GenerationProfileEditor"
);
const { db } = await import("../src/db/db"),
  { createGenerationProfileRepository } = await import(
    "../src/repository/generationProfileRepository"
  );
const repository = createGenerationProfileRepository(),
  doc = dom.window.document;
const retainedChannels = Channel.all.size;
let materials = generationSnapshotFixture(),
  materialReads = 0;
const readMaterials = async () => {
  materialReads++;
  return { ...structuredClone(materials), dungeonThemes: [] };
};
const readerFactory = (
  profile: ReturnType<typeof generationProfileFixture>,
) => ({ read: async () => ({ ...structuredClone(materials), profile }) });
beforeEach(async () => {
  for (const table of db.tables) await table.clear();
  materials = generationSnapshotFixture();
  materialReads = 0;
});
after(async () => {
  await db.delete();
  dom.window.close();
});
async function settle(condition: () => boolean) {
  for (let n = 0; n < 150 && !condition(); n++)
    await act(async () => {
      await new Promise((r) => setTimeout(r, 2));
    });
  assert.ok(condition(), "UI did not settle");
}
function field(label: string, container: ParentNode = doc) {
  const el = container.querySelector(`[aria-label="${label}"]`);
  assert.ok(el, label);
  return el as HTMLInputElement & HTMLSelectElement & HTMLTextAreaElement;
}
function button(text: string, container: ParentNode = doc) {
  const el = [...container.querySelectorAll("button")].find(
    (b) => b.textContent === text,
  );
  assert.ok(el, text);
  return el;
}
const click = (text: string, container: ParentNode = doc) =>
  act(async () => {
    button(text, container).click();
    await new Promise((r) => setTimeout(r, 2));
  });
const input = (label: string, value: string, container: ParentNode = doc) =>
  act(async () => {
    const el = field(label, container),
      proto =
        el.tagName === "TEXTAREA"
          ? dom.window.HTMLTextAreaElement.prototype
          : dom.window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
    el.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
const select = (label: string, value: string, container: ParentNode = doc) =>
  act(async () => {
    const el = field(label, container);
    el.value = value;
    el.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  });
const toggle = (label: string, container: ParentNode = doc) =>
  act(async () => {
    field(label, container).click();
  });
async function mount(
  download: typeof import("../src/utils/exportImport").downloadJson = () => {},
  container: HTMLElement = doc.getElementById("root")!,
) {
  const root = createRoot(container);
  await act(async () =>
    root.render(
      createElement(GenerationProfileEditor, {
        repository,
        readMaterials,
        readerFactory,
        download,
      }),
    ),
  );
  await settle(() => !button("Export JSON", container).disabled);
  return () => act(async () => root.unmount());
}
async function upload(label: string, text: string) {
  await act(async () => {
    const el = field(label);
    Object.defineProperty(el, "files", {
      configurable: true,
      value: [
        { size: new TextEncoder().encode(text).length, text: async () => text },
      ],
    });
    el.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  });
}
test("actual profile editor preserves invalid numeric drafts, saves all sections and sanitizes Markdown", async () => {
  const close = await mount();
  try {
    await input("設定名", "地下城の設定");
    await input("最小部屋数", "-");
    assert.equal(field("最小部屋数").value, "-");
    assert.equal(button("保存").disabled, true);
    await input("最小部屋数", "3");
    await input("最大部屋数", "7");
    await input("生成設定タグ", "地下, 地下,TRPG");
    await select("ダンジョン構造", "branching");
    await click("詳細設定");
    await input("マップ幅（セル）", "64");
    await input("部屋の床セル総数上限", "800");
    await select("詳細設定の項目", "topology");
    await input("追加接続の最大数", "2");
    await select("詳細設定の項目", "rooms");
    await click("Room Theme規則を追加");
    await input("Room Theme規則1 ID", materials.roomThemes[0].id);
    await input("Room Theme規則1 最小出現数", "2");
    await input("Room Theme規則1 最大出現数", "4");
    await input("Room Theme規則1 重み", "0");
    await select("詳細設定の項目", "placement");
    await click("Piece重みを追加");
    await input("Piece重み1 ID", "missing-piece");
    await input("Piece重み1 重み", "99");
    assert.match(doc.body.textContent!, /未解決参照: missing-piece/);
    await toggle("90度を許可");
    await input("接続ごとの通路長上限", "200");
    await select("詳細設定の項目", "factions");
    await input("勢力数の最大値", "3");
    await select("詳細設定の項目", "encounters");
    await input("Encounter総数上限", "30");
    await select("詳細設定の項目", "contents");
    await input("monster 最小数量", "2");
    await input("monster 最大数量", "4");
    await select("詳細設定の項目", "limits");
    await input("Entity総数上限", "100");
    await click("説明");
    await input(
      "生成設定の説明（Markdown）",
      "## 方針\n**強調**<script>bad()</script><img src=x onerror=bad()>",
    );
    const preview = field("生成設定の説明プレビュー");
    assert.ok(preview.querySelector("h2"));
    assert.ok(preview.querySelector("strong"));
    assert.equal(preview.querySelector("script,img"), null);
    await click("保存");
    await settle(() => doc.body.textContent!.includes("保存しました。"));
    const p = (await repository.list())[0];
    assert.deepEqual(p.scale.roomCount, { min: 3, max: 7 });
    assert.equal(p.scale.maxMapWidthCells, 64);
    assert.equal(p.roomComposition.roomThemeRules[0].weight, 0);
    assert.equal(p.roomComposition.roomThemeRules[0].minCount, 2);
    assert.equal(p.placement.pieceWeights[0].definitionId, "missing-piece");
    assert.deepEqual(p.placement.allowedRotations, [0, 180, 270]);
    assert.equal(
      p.contents.optionalContentsByKind.monster.quantityPerGroup.max,
      4,
    );
    assert.equal(p.limits.maxTotalEntities, 100);
    assert.deepEqual(p.tags, ["TRPG", "地下"]);
  } finally {
    await close();
  }
});
test("presets create editable copies with dirty guards; duplication and permanent delete preserve source definitions", async () => {
  const close = await mount();
  try {
    const preset = [...doc.querySelectorAll("aside button")].find((b) =>
      b.textContent?.startsWith("Standard Branching Dungeon"),
    ) as HTMLButtonElement;
    await act(async () => preset.click());
    assert.equal(field("最小部屋数").value, "10");
    assert.match(doc.body.textContent!, /未保存の変更/);
    await click("新規");
    assert.ok(field("生成設定の未保存変更"));
    await click("キャンセル");
    assert.equal(field("最小部屋数").value, "10");
    await click("保存");
    await settle(() => doc.body.textContent!.includes("保存しました。"));
    const original = (await repository.list())[0];
    assert.ok(!original.id.startsWith("builtin-"));
    await click("複製");
    await input("設定名", "複製の設定");
    await click("保存");
    await settle(
      () =>
        doc.body.textContent!.includes("保存しました。") &&
        doc.querySelectorAll("aside article").length === 2,
    );
    await click("削除");
    await click("削除を確定");
    await settle(() => doc.body.textContent!.includes("削除しました。"));
    assert.deepEqual(
      (await repository.list()).map((p) => p.id),
      [original.id],
    );
  } finally {
    await close();
  }
});
test("adjacency editor and read-only reference search preserve exact external IDs and default weights", async () => {
  const close = await mount();
  try {
    await click("詳細設定");
    await select("詳細設定の項目", "rooms");
    await click("隣接規則を追加");
    await input("隣接規則1 ID", materials.roomThemes[0].id);
    await input("隣接先1 ID", materials.roomThemes[0].id);
    await select("隣接規則1 隣接の条件", "required");
    await input("隣接規則1 好みの重み", "");
    await click("保存");
    await settle(() => doc.body.textContent!.includes("保存しました。"));
    const rule = (await repository.list())[0].roomComposition.adjacencyRules[0];
    assert.equal(rule.relation, "required");
    assert.equal(rule.sourceRoomThemeId, materials.roomThemes[0].id);
    assert.equal(rule.preferenceWeight, undefined);
    assert.equal(await db.roomThemes.count(), 0);
    await click("Room Theme規則を追加");
    await input("Room Theme規則1検索", "礼拝堂");
    await click(
      `${materials.roomThemes[0].name} / ${materials.roomThemes[0].id}`,
    );
    assert.equal(field("Room Theme規則1 ID").value, materials.roomThemes[0].id);
    assert.equal(field("Room Theme規則1 重み").value, "1");
  } finally {
    await close();
  }
});
test("exports current/selected/filtered/all saved profiles, search/tag filters and pagination retain hidden selections", async () => {
  const profiles = Array.from({ length: 55 }, (_, i) => ({
    ...generationProfileFixture(),
    id: `p${i}`,
    name: `設定${String(i).padStart(2, "0")}`,
    tags: i % 2 ? ["odd"] : ["even"],
  }));
  await repository.saveMany(profiles, "skip");
  const output: unknown[] = [],
    close = await mount((value) => {
      output.push(value);
    });
  try {
    assert.equal(doc.querySelectorAll("aside article").length, 50);
    await act(async () =>
      doc.querySelector<HTMLInputElement>("aside article input")!.click(),
    );
    await click("次の50件");
    assert.equal(doc.querySelectorAll("aside article").length, 5);
    await input("生成設定検索", "設定54");
    await act(async () =>
      doc
        .querySelector<HTMLButtonElement>("aside article .content-item")!
        .click(),
    );
    await settle(() => field("設定名").value === "設定54");
    await click("Export JSON");
    for (const scope of ["selected", "filtered", "all"]) {
      await select("生成設定の出力対象", scope);
      await click("Export JSON");
    }
    await settle(() => output.length === 4);
    assert.equal((output[0] as { type: string }).type, "generation-profile");
    assert.deepEqual(
      output
        .slice(1)
        .map((o) => (o as { profiles: unknown[] }).profiles.length),
      [1, 1, 55],
    );
    await input("生成設定検索", "");
    await select("生成設定タグ絞り込み", "odd");
    assert.equal(doc.querySelectorAll("aside article").length, 27);
  } finally {
    await close();
  }
});
test("profile import collisions support skip/new ID without silently replacing the unsaved draft", async () => {
  const p = generationProfileFixture();
  await repository.saveMany([p], "skip");
  const close = await mount();
  try {
    await input("設定名", "未保存の設定");
    await click("Import JSON");
    await click("キャンセル");
    assert.equal(field("設定名").value, "未保存の設定");
    await upload(
      "生成設定JSONファイル",
      JSON.stringify(buildProfileExport([{ ...p, name: "衝突する設定" }])),
    );
    assert.ok(field("生成設定Importの確認"));
    await select("生成設定ID衝突時の処理", "new-id");
    await click("Importを実行");
    await settle(() => doc.body.textContent!.includes("新規ID発行 1件"));
    assert.equal((await repository.list()).length, 2);
    assert.equal(field("設定名").value, "未保存の設定");
  } finally {
    await close();
  }
});
test("preview constructs and exports fixed Recipe, detects stale results, applies limited overrides and restores from JSON without registering libraries", async () => {
  const output: unknown[] = [],
    close = await mount((value) => {
      output.push(value);
    });
  try {
    await input("設定名", "未保存プレビュー");
    await click("入力の確認・Recipe");
    await input("生成シード", "fixed-seed");
    await toggle("部屋数を今回だけ上書き");
    await input("上書き部屋数最小", "2");
    await input("上書き部屋数最大", "3");
    await click("事前検証・Recipe作成");
    await settle(() =>
      doc.body.textContent!.includes("探索の入力を準備できました"),
    );
    assert.match(field("事前検証結果").textContent!, /未評価/);
    await click("Recipe JSONを出力");
    await settle(() => output.length === 1);
    const recipe = (
      output[0] as {
        recipe: Awaited<ReturnType<typeof createGenerationRecipe>>;
      }
    ).recipe;
    assert.equal(recipe.seed, "fixed-seed");
    assert.deepEqual(recipe.inputSnapshot.effectiveSettings.scale.roomCount, {
      min: 2,
      max: 3,
    });
    assert.equal(await db.generationProfiles.count(), 0);
    await click("基本設定");
    await input("設定名", "編集後");
    await click("入力の確認・Recipe");
    assert.match(field("事前検証結果").textContent!, /前回確認時/);
    materials = structuredClone(materials);
    materials.contents = [];
    materials.roomThemes = [];
    await upload("Recipe JSONファイル", JSON.stringify(output[0]));
    await settle(() =>
      field("事前検証結果").textContent!.includes("Recipe内の素材だけ"),
    );
    assert.match(field("事前検証結果").textContent!, /探索の入力を準備/);
    assert.equal(await db.contentDefinitions.count(), 0);
    assert.equal(await db.generationProfiles.count(), 0);
  } finally {
    await close();
  }
});
test("Recipe import explains unsupported versions and fingerprint corruption; auto seed is explicit and valid", async () => {
  const r = structuredClone(
      await createGenerationRecipe(materials, "imported"),
    ),
    close = await mount();
  try {
    await click("入力の確認・Recipe");
    await click("シードを自動生成");
    assert.match(field("生成シード").value, /^[0-9a-f]{32}$/);
    r.generatorVersion = "future";
    await upload(
      "Recipe JSONファイル",
      JSON.stringify({
        schemaVersion: "1.0.0",
        type: "generation-recipe",
        recipe: r,
      }),
    );
    await settle(() =>
      doc.body.textContent!.includes("GENERATOR_VERSION_UNAVAILABLE"),
    );
    assert.match(field("事前検証結果").textContent!, /内容確認のみ/);
    r.inputSnapshot.contents[0].name = "corrupt";
    await upload(
      "Recipe JSONファイル",
      JSON.stringify({
        schemaVersion: "1.0.0",
        type: "generation-recipe",
        recipe: r,
      }),
    );
    await settle(() =>
      doc.body.textContent!.includes("INPUT_FINGERPRINT_MISMATCH"),
    );
  } finally {
    await close();
  }
});
test("two editor windows refresh clean records, retain dirty edits, reject stale saves and update read-only materials", async () => {
  await repository.saveMany([generationProfileFixture()], "skip");
  const second = doc.createElement("div");
  doc.body.append(second);
  const closeOne = await mount(),
    closeTwo = await mount(() => {}, second),
    first = doc.getElementById("root")!;
  try {
    for (const container of [first, second])
      await act(async () =>
        container
          .querySelector<HTMLButtonElement>("aside article .content-item")!
          .click(),
      );
    await settle(
      () =>
        field("設定名", first).value === generationProfileFixture().name &&
        field("設定名", second).value === generationProfileFixture().name,
    );
    await input("設定名", "更新1", first);
    await click("保存", first);
    await settle(() => field("設定名", second).value === "更新1");
    await input("設定名", "未保存2", second);
    await input("設定名", "更新2", first);
    await click("保存", first);
    await settle(() => second.textContent!.includes("保持しています"));
    assert.equal(field("設定名", second).value, "未保存2");
    await click("保存", second);
    await settle(() =>
      second.textContent!.includes("別ウィンドウで更新または削除"),
    );
    const before = materialReads;
    const channel = new Channel(CONTENT_CHANNEL);
    await act(async () =>
      channel.postMessage({ type: CONTENT_LIBRARY_UPDATED }),
    );
    channel.close();
    await settle(() => materialReads > before);
    assert.equal(field("設定名", second).value, "未保存2");
  } finally {
    await closeOne();
    await closeTwo();
    second.remove();
  }
  assert.equal(Channel.all.size, retainedChannels);
});
test("failed saves retain valid drafts and pending transitions until retry succeeds", async () => {
  let fail = true;
  const container = doc.getElementById("root")!,
    root = createRoot(container);
  await act(async () =>
    root.render(
      createElement(GenerationProfileEditor, {
        repository: {
          ...repository,
          save: async (...args) => {
            if (fail) throw new Error("保存領域不足");
            return repository.save(...args);
          },
        },
        readMaterials,
        readerFactory,
      }),
    ),
  );
  await settle(() => !button("Export JSON").disabled);
  try {
    await input("設定名", "失敗時にも保持");
    await click("新規");
    await click("保存して続ける");
    assert.match(doc.body.textContent!, /保存領域不足/);
    assert.ok(field("生成設定の未保存変更"));
    assert.equal(field("設定名").value, "失敗時にも保持");
    fail = false;
    await click("保存して続ける");
    await settle(() => !doc.querySelector('[role="dialog"]'));
    assert.equal((await repository.list())[0].name, "失敗時にも保持");
  } finally {
    await act(async () => root.unmount());
  }
});
test("invalid Recipe does not replace a previously verified snapshot", async () => {
  const output: unknown[] = [],
    close = await mount((value) => {
      output.push(value);
    });
  try {
    await click("入力の確認・Recipe");
    await input("生成シード", "verified");
    await click("事前検証・Recipe作成");
    await settle(() => doc.body.textContent!.includes("探索の入力を準備"));
    const before = field("事前検証結果").textContent;
    await upload("Recipe JSONファイル", "{");
    await settle(() => !!doc.querySelector('[role="alert"]'));
    assert.equal(field("事前検証結果").textContent, before);
    await click("Recipe JSONを出力");
    await settle(() => output.length === 1);
    assert.equal(
      (output[0] as { recipe: { seed: string } }).recipe.seed,
      "verified",
    );
  } finally {
    await close();
  }
});
