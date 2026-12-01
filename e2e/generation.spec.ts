import { test, expect } from "@playwright/test";
import {
  integratedFixture,
  integratedContext,
} from "../tests/fixtures/integratedGenerationFixture";
import { buildRecipeExport } from "../src/model/generation/recipe";
import { bareExplorationInput } from "../tests/fixtures/scenarioFixture";
import { largePreviewCandidate } from "../tests/fixtures/largePreviewCandidate";
import { readFile, writeFile } from "node:fs/promises";
async function instrument(page: import("@playwright/test").Page) {
  await page.addInitScript(() => {
    const Original = window.Worker;
    const state = {
      created: 0,
      terminated: 0,
      live: 0,
      messages: 0,
      progress: 0,
    };
    Object.assign(window, { workerAudit: state });
    window.Worker = class extends Original {
      constructor(...args: ConstructorParameters<typeof Worker>) {
        super(...args);
        state.created++;
        state.live++;
        this.addEventListener("message", (e) => {
          state.messages++;
          if (e.data?.type === "progress") state.progress++;
        });
      }
      terminate() {
        state.terminated++;
        state.live--;
        super.terminate();
      }
    };
  });
}
async function importRecipe(
  page: import("@playwright/test").Page,
  recipe: unknown,
) {
  await page.getByLabel("Recipe JSONファイル").setInputFiles({
    name: "recipe.gm.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(recipe)),
  });
  await expect(
    page.getByRole("button", { name: "生成開始", exact: true }),
  ).toBeEnabled();
}
async function generate(page: import("@playwright/test").Page) {
  await page.getByRole("button", { name: "生成開始", exact: true }).click();
  await expect(page.getByLabel("生成候補の比較")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "この候補を新規保存", exact: true }),
  ).toBeEnabled();
}
test("production: default empty libraries, real Worker, exports, regeneration, Player privacy and new-document navigation", async ({
  page,
  context,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await instrument(page);
  await page.goto("/?generation=1");
  await page.getByLabel("生成シード", { exact: true }).fill("generation-ui-0");
  await page
    .getByRole("button", {
      name: "設定を確認・最新素材でRecipe作成",
      exact: true,
    })
    .click();
  await generate(page);
  await expect(page.locator("[data-room]")).toHaveCount(7); // Fixed initial draft seed; detects a silent alternate generator.
  const audit = await page.evaluate(() => (window as any).workerAudit);
  expect(audit.created).toBe(1);
  expect(audit.live).toBe(0);
  expect(audit.progress).toBeGreaterThan(0);
  await page
    .getByRole("button", { name: "同じRecipeで再生成", exact: true })
    .click();
  await expect(
    page.getByLabel("生成候補の比較").locator(".generation-candidates button"),
  ).toHaveCount(2);
  await expect(
    page.getByRole("button", { name: "この候補を新規保存", exact: true }),
  ).toBeEnabled();
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "候補のRecipe（GM専用）", exact: true })
    .click();
  const file = await download;
  const path = await file.path();
  expect(path).not.toBeNull();
  const recipe = JSON.parse(await readFile(path!, "utf8"));
  expect(recipe.recipe.seed).toBe("generation-ui-0");
  await page.getByRole("button", { name: "Player表示", exact: true }).click();
  await expect(page.getByLabel("生成設定", { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("生成レポート", { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("生成候補の詳細", { exact: true })).toHaveCount(
    0,
  );
  await expect(page.locator("body")).not.toContainText("generation-ui-0");
  await expect(
    page.getByRole("button", { name: "Player用 SVGを出力", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "GM表示", exact: true }).click();
  await page
    .getByLabel("生成Documentの保存名")
    .fill("E2E 保存した新規ダンジョン");
  const saveStart = Date.now();
  await page
    .getByRole("button", { name: "この候補を新規保存", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "編集画面で開く", exact: true }),
  ).toBeEnabled();
  const saveMs = Date.now() - saveStart;
  const navigationStart = Date.now();
  const popup = context.waitForEvent("page");
  await page
    .getByRole("button", { name: "編集画面で開く", exact: true })
    .click();
  const editor = await popup;
  await editor.waitForLoadState();
  await expect(
    editor.locator('input[value="E2E 保存した新規ダンジョン"]'),
  ).toBeVisible();
  const url = editor.url();
  expect(url).toContain("dungeonId=");
  await editor.reload();
  await expect(
    editor.locator('input[value="E2E 保存した新規ダンジョン"]'),
  ).toBeVisible();
  expect(editor.url()).toBe(url);
  const navigationAndReloadMs = Date.now() - navigationStart;
  const openEditor = page.getByRole("button", { name: "編集画面で開く", exact: true });
  await editor.getByLabel("ダンジョン名").fill("未保存の編集を保持");
  await openEditor.click();
  expect(context.pages()).toHaveLength(2);
  await expect(editor.getByLabel("ダンジョン名")).toHaveValue("未保存の編集を保持");
  await editor.close();
  const reopenedPopup = page.waitForEvent("popup");
  await openEditor.click();
  const reopened = await reopenedPopup;
  await expect(reopened.getByLabel("ダンジョン名")).toHaveValue("E2E 保存した新規ダンジョン");
  expect(reopened.url()).toBe(url);
  await reopened.close();
  expect(errors).toEqual([]);
  await page.getByText("この候補の設定・実測時間", { exact: true }).click();
  const workerTimes = await page
    .getByLabel("実行時間", { exact: true })
    .innerText();
  await writeFile(
    info.outputPath("worker-and-save-performance.json"),
    JSON.stringify({ workerTimes, saveMs, navigationAndReloadMs }, null, 2),
  );
  await page.locator(".generation-workspace").evaluate((el) => {
    el.scrollTop = 0;
  });
  await page.screenshot({ path: info.outputPath("workspace.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("heading", { name: "ダンジョン自動生成", exact: true }),
  ).toBeVisible();
  expect(
    await page
      .locator(".generation-workspace")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  await page.screenshot({ path: info.outputPath("workspace-narrow.png") });
});
test("production: rich Recipe Worker matches direct pipeline and Player DOM/export have no GM data", async ({
  page,
}, info) => {
  const { candidate } = await integratedFixture("castle", "browser-comparison");
  await instrument(page);
  await page.goto("/?generation=1");
  await importRecipe(page, await buildRecipeExport(candidate.recipe));
  await generate(page);
  const pending = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Plan JSON（GM専用）", exact: true })
    .click();
  const file = await pending,
    json = JSON.parse(await readFile((await file.path())!, "utf8"));
  expect(json.plan).toEqual(JSON.parse(JSON.stringify(candidate.plan)));
  expect(json.report).toEqual(candidate.report);
  for (const name of [
    "勢力支配",
    "本拠地",
    "勢力境界",
    "遭遇・Entity概要",
    "目的・重要地点",
    "手掛かり",
  ])
    await page.getByRole("checkbox", { name, exact: true }).check();
  await page
    .getByLabel("GMプレビュー", { exact: true })
    .screenshot({
      path: info.outputPath("generation-preview.jpg"),
      type: "jpeg",
      quality: 85,
    });
  await page.getByRole("button", { name: "Player表示", exact: true }).click();
  for (const f of candidate.document.factions)
    await expect(page.locator("body")).not.toContainText(
      f.factionSnapshot.name,
    );
  await expect(page.locator("body")).not.toContainText("Entity");
  const svgDownload = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Player用 SVGを出力", exact: true })
    .click();
  const svg = await readFile((await (await svgDownload).path())!, "utf8");
  expect(svg).not.toContain('stroke-dasharray="6 4"');
  for (const f of candidate.document.factions)
    expect(svg).not.toContain(f.factionSnapshot.name);
});
test("production: terminate a running large job, retain success, and regenerate without live Worker leaks", async ({
  page,
}, info) => {
  const { candidate } = await integratedFixture("empty", "cancel-browser");
  await instrument(page);
  await page.goto("/?generation=1");
  await importRecipe(page, await buildRecipeExport(candidate.recipe));
  await generate(page);
  const input = await bareExplorationInput();
  input.profileSnapshot.scale.roomCount = { min: 200, max: 200 };
  input.profileSnapshot.scale.maxMapWidthCells = 512;
  input.profileSnapshot.scale.maxMapHeightCells = 512;
  input.profileSnapshot.limits.maxTotalWorkUnits = 10000000;
  const c = await integratedContext(input, "browser-cancel-200");
  await importRecipe(page, await buildRecipeExport(c.recipe));
  await page.getByRole("button", { name: "生成開始", exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => (window as any).workerAudit.progress))
    .toBeGreaterThan(10);
  const cancelStart = Date.now();
  await page.getByRole("button", { name: "中断", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "生成を中断しました" }).first(),
  ).toBeVisible();
  await expect(page.locator("[data-room]")).toHaveCount(1);
  expect(await page.evaluate(() => (window as any).workerAudit.live)).toBe(0);
  const cancelMs = Date.now() - cancelStart;
  for (let i = 0; i < 3; i++) {
    await page
      .getByRole("button", { name: "同じRecipeで再生成", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "この候補を新規保存", exact: true }),
    ).toBeEnabled();
    expect(await page.evaluate(() => (window as any).workerAudit.live)).toBe(0);
  }
  await writeFile(
    info.outputPath("cancel-and-lifecycle.json"),
    JSON.stringify(
      {
        cancelMs,
        audit: await page.evaluate(() => (window as any).workerAudit),
      },
      null,
      2,
    ),
  );
});
test("production preview capacity: validated 1,10,40,100,200 room fixtures", async ({
  page,
}, info) => {
  const results: unknown[] = [];
  await page.goto("http://127.0.0.1:4178/e2e/preview.html");
  await page.waitForFunction(
    () => typeof (window as any).mountPreview === "function",
  );
  for (const count of [1, 10, 40, 100, 200]) {
    const candidate = await largePreviewCandidate(count),
      metric = await page.evaluate(
        async (c) => await (window as any).mountPreview(c),
        candidate,
      );
    expect(metric.rooms).toBe(count);
    const interact = async (name: string) => {
      const start = Date.now();
      await page.getByRole("button", { name, exact: true }).click();
      return Date.now() - start;
    };
    const zoomMs = await interact("マップを拡大");
    const selected = page.locator("[data-room]").first();
    const selectStart = Date.now();
    await selected.press("Enter");
    const selectionMs = Date.now() - selectStart;
    const toggleStart = Date.now();
    await page
      .getByRole("checkbox", { name: "グリッド", exact: true })
      .uncheck();
    const layerMs = Date.now() - toggleStart;
    const map = page.getByLabel("自動生成マップ（編集不可）");
    const box = (await map.boundingBox())!;
    const panStart = Date.now();
    await page.mouse.move(box.x + 5, box.y + 5);
    await page.mouse.down();
    await page.mouse.move(box.x + 35, box.y + 20);
    await page.mouse.up();
    const panMs = Date.now() - panStart;
    results.push({
      roomCount: count,
      ...metric,
      zoomMs,
      selectionMs,
      layerMs,
      panMs,
      fixture: "validated fixed line layout; upstream search excluded",
    });
    expect(metric.renderMs).toBeLessThan(2500);
  }
  await writeFile(
    info.outputPath("preview-performance.json"),
    JSON.stringify(results, null, 2),
  );
  await page.screenshot({
    path: info.outputPath("preview-200.png"),
    fullPage: true,
  });
});
