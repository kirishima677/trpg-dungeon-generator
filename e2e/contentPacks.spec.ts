import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

async function openPopup(page: Page, name: string) {
  const popup = page.context().waitForEvent("page");
  await page.getByRole("button", { name, exact: true }).click();
  return popup;
}
async function downloadFile(link: Locator) {
  const pending = link.page().waitForEvent("download");
  await link.click();
  const download = await pending;
  const file = await download.path();
  expect(download.suggestedFilename()).toMatch(/\.json$/);
  expect(file).not.toBeNull();
  return file!;
}
async function chooseImport(page: Page, file: string) {
  const pending = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import JSON", exact: true }).click();
  await (await pending).setFiles(file);
}

test("production: download and import Core and Fortress into empty Libraries, generate, save, and open the new Document", async ({ page, context }) => {
  test.setTimeout(90_000);
  const requests: string[] = [];
  context.on("request", request => {
    if (request.url().includes("/samples/content-packs/")) requests.push(new URL(request.url()).pathname);
  });
  await page.goto("/");
  const workspace = await openPopup(page, "自動生成");
  const link = workspace.getByRole("link", { name: "標準Library・Content Packをダウンロード" });
  await expect(link).toBeVisible();
  expect(requests).toHaveLength(0);
  const opened = context.waitForEvent("page");
  await link.click();
  const catalog = await opened;
  await expect(catalog.getByRole("heading", { name: "標準Library・Content Pack" })).toBeVisible();
  expect(requests).toEqual(["/samples/content-packs/index.html"]);
  const core = catalog.locator("#core-fantasy"), fortress = catalog.locator("#faction-fortress");
  await core.getByText("Piece 16件（1ファイルずつ）", { exact: true }).click();
  const pieceLinks = core.locator('a[href*="/pieces/"]');
  await expect(pieceLinks).toHaveCount(16);
  const pieceEditor = await openPopup(page, "ピースエディタ");
  for (const link of await pieceLinks.all()) {
    const file = await downloadFile(link);
    const source = JSON.parse(await readFile(file, "utf8"));
    await chooseImport(pieceEditor, file);
    await expect(pieceEditor.getByLabel("ピース名称")).toHaveValue(source.piece.name);
  }
  await pieceEditor.close();

  const libraries = [
    { editor: "コンテンツ", title: "Content JSON", sections: [core, fortress] },
    { editor: "Room Theme管理", title: "Room Theme JSON", sections: [core, fortress] },
    { editor: "Faction管理", title: "Faction JSON", sections: [fortress] },
    { editor: "Encounter管理", title: "Encounter JSON", sections: [fortress] },
    { editor: "テーマ管理", title: "Dungeon Theme JSON", sections: [fortress] },
    { editor: "生成設定", title: "Profile JSON", sections: [fortress] },
  ];
  for (const library of libraries) {
    const editor = await openPopup(page, library.editor);
    for (const section of library.sections) {
      const file = await downloadFile(section.getByRole("link", { name: new RegExp(`^${library.title}`) }));
      await chooseImport(editor, file);
      const confirm = editor.getByRole("button", { name: "Importを実行", exact: true });
      await confirm.click();
      await expect(confirm).toHaveCount(0);
      await expect(editor.getByRole("status").filter({ hasText: /Import完了/ })).toContainText("スキップ 0件");
    }
    await editor.close();
  }
  await catalog.close();

  await workspace.getByLabel("Generation Profile", { exact: true }).selectOption("fantasy-faction-fortress-profile-rivals");
  await workspace.getByLabel("Dungeon Theme", { exact: true }).selectOption("fantasy-faction-fortress-theme-main");
  await workspace.getByLabel("生成シード", { exact: true }).fill("phase403-faction-fortress-rivals-00");
  await workspace.getByRole("button", { name: "設定を確認・最新素材でRecipe作成", exact: true }).click();
  const run = workspace.getByRole("button", { name: "生成開始", exact: true });
  await expect(run).toBeEnabled();
  const recipeDownload = workspace.waitForEvent("download");
  await workspace.getByRole("button", { name: "準備したRecipeを出力（GM専用）", exact: true }).click();
  const exported = JSON.parse(await readFile((await (await recipeDownload).path())!, "utf8"));
  const fixed = JSON.parse(await readFile("public/samples/content-packs/faction-fortress/recipe.json", "utf8"));
  expect(exported.recipe.inputFingerprint).toEqual(fixed.recipe.inputFingerprint);
  await run.click();
  await expect(workspace.locator(".generation-map [data-room]")).toHaveCount(7);
  await expect(workspace.getByLabel("生成候補の比較")).toContainText("勢力3");
  await workspace.getByRole("button", { name: "Player表示", exact: true }).click();
  await expect(workspace.getByRole("link", { name: "標準Library・Content Packをダウンロード" })).toHaveCount(0);
  await expect(workspace.locator("body")).not.toContainText("門盾の守備隊");
  await workspace.getByRole("button", { name: "GM表示", exact: true }).click();
  await workspace.getByLabel("生成Documentの保存名").fill("Packの城塞");
  await workspace.getByRole("button", { name: "この候補を新規保存", exact: true }).click();
  const editor = await openPopup(workspace, "編集画面で開く");
  await expect(editor.getByLabel("ダンジョン名")).toHaveValue("Packの城塞");
  expect(editor.url()).toContain("dungeonId=");
});
