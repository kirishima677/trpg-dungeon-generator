# Phase 3.5-06の再現手順

同一マシン・Chromium・Node・lockfileで、開始点 `055c639`、製品変更済み `273b1c3` を順に測定する。変更がない設定は既存値を使用する。Linux CIではローカルmacOSの時間を比較基準にしない。

```sh
npm ci
npx playwright install chromium
QUALITY_OUT=node_modules/.cache/quality/react-worker/before-fast npm run quality:fast
QUALITY_OUT=node_modules/.cache/quality/react-worker/before-gate npm run quality:gate
QUALITY_OUT=node_modules/.cache/quality/react-worker/before-analysis npm run analyze:all
QUALITY_OUT=node_modules/.cache/quality/react-worker/before-repeat npm run analyze:complexity
npm run audit:codebase -- --ref 055c639 --out node_modules/.cache/quality/react-worker/before-codebase
# Afterでも同条件で出力先をafter-*へ
QUALITY_OUT=node_modules/.cache/quality/react-worker/after-compare npm run quality:compare -- --before node_modules/.cache/quality/react-worker/before-analysis/quality-report.json --after node_modules/.cache/quality/react-worker/after-analysis/quality-report.json
npm run docs:check
```

## 実行時の反復

以下のRecipe生成コードをプロジェクトルートの`node_modules/.cache/quality/react-worker/large-recipe.mts`へコピーする。両Refで同じJSONを使用する。これは200部屋要求の中断用で、生成成功を要求するfixtureではない。

```ts
import { bareExplorationInput } from '../../../../tests/fixtures/scenarioFixture';
import { integratedContext } from '../../../../tests/fixtures/integratedGenerationFixture';
import { buildRecipeExport } from '../../../../src/model/generation/recipe';
import { writeFile } from 'node:fs/promises';

const input = await bareExplorationInput();
input.profileSnapshot.scale.roomCount = { min: 200, max: 200 };
input.profileSnapshot.scale.maxMapWidthCells = 512;
input.profileSnapshot.scale.maxMapHeightCells = 512;
input.profileSnapshot.limits.maxTotalWorkUnits = 10_000_000;
const { recipe } = await integratedContext(input, 'browser-cancel-200');
await writeFile(process.argv[2], JSON.stringify(await buildRecipeExport(recipe)));
```

```sh
node_modules/.bin/tsx --tsconfig tsconfig.app.json node_modules/.cache/quality/react-worker/large-recipe.mts /tmp/phase06-large-recipe.json
npm run build
node /tmp/phase06-perf.mjs dist /tmp/phase06-large-recipe.json /tmp/phase06-runtime.json
```

下の計測コードを一時ファイル `/tmp/phase06-perf.mjs` に保存し、リポジトリルートから実行する。計測対象は本番ビルド。ポートはループバックの空きポートを選ぶ。テスト用のWorker listenerは製品の解除数から除外する。別checkoutまたは着手前のdistコピーを用い、Before/Afterを並列実行しない。使用したChromium環境では別途 `PLAYWRIGHT_BROWSERS_PATH=/private/tmp/trpg-generation-browsers` を指定した。Macでローカル実行制限がある場合は許可済みのブラウザプロセスで実行する。

```js
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { createServer } from 'node:http';
import { resolve, extname } from 'node:path';
import assert from 'node:assert/strict';
const require = createRequire(`${process.cwd()}/package.json`);
const { chromium, expect } = require('@playwright/test');
const [dist, recipePath, output] = process.argv.slice(2);
const directory = resolve(dist);
const contentTypes = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};
const server = createServer(async (request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  const file = resolve(directory, '.' + (path === '/' ? '/index.html' : path));
  if (!file.startsWith(directory+'/')) { response.writeHead(404).end(); return; }
  try {
    const body = await readFile(file);
    response.writeHead(200, {'Content-Type':contentTypes[extname(file)] ?? 'application/octet-stream'}).end(body);
  } catch { response.writeHead(404).end(); }
});
await new Promise((resolve, reject) => {server.on('error', reject); server.listen(0,'127.0.0.1',resolve);});
const baseURL = 'http://127.0.0.1:' + server.address().port;
const largeRecipe = await readFile(recipePath);
const browser = await chromium.launch();
try {
  const context = await browser.newContext({baseURL,viewport:{width:1500,height:1000}});
  await context.addInitScript(() => {
    const Original = window.Worker;
    const state = {created:0, terminated:0, live:0, progress:0, listeners:0, longTasks:[]};
    if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
      const observer = new PerformanceObserver(list => state.longTasks.push(...list.getEntries().map(e=>e.duration)));
      observer.observe({type:'longtask',buffered:true});
    }
    window.lifecycleMeasurement = state;
    window.Worker = class extends Original {
      #listeners = new Set();
      constructor(...args) {
        super(...args);
        state.created++;
        state.live++;
        super.addEventListener('message', event=> { if(event.data?.type==='progress')state.progress++; });
      }
      addEventListener(type, listener, options) {
        super.addEventListener(type,listener,options);
        this.#listeners.add(listener);
        state.listeners++;
      }
      removeEventListener(type, listener, options) {
        super.removeEventListener(type,listener,options);
        if(this.#listeners.delete(listener))state.listeners--;
      }
      terminate() {
        super.terminate();
        state.terminated++;
        state.live--;
      }
    };
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  const button = (p,name) => p.getByRole('button',{name,exact:true});
  const memory = async session => (await session.send('Runtime.getHeapUsage')).usedSize;
  const snapshot = async () => {
    const beforeGC = await memory(cdp);
    await cdp.send('HeapProfiler.collectGarbage');
    return { beforeGC, afterGC:await memory(cdp), worker:await page.evaluate(()=>window.lifecycleMeasurement) };
  };
  const before = await page.goto('/?generation=1');
  assert.ok(before?.ok());
  await page.getByLabel('生成シード',{exact:true}).fill('generation-ui-0');
  await button(page,'設定を確認・最新素材でRecipe作成').click();
  await expect(button(page,'生成開始')).toBeEnabled();
  const save = button(page,'この候補を新規保存');
  const opened = button(page,'編集画面で開く');
  const waitCandidate = () => expect(save).toBeEnabled();
  const initial = await snapshot();
  await button(page,'生成開始').click();
  await waitCandidate();
  const rerun = button(page,'同じRecipeで再生成');
  async function replay() {
    const index = await page.evaluate(()=>window.lifecycleMeasurement.created);
    const t = performance.now();
    await rerun.click();
    await expect.poll(()=>page.evaluate(()=>window.lifecycleMeasurement.created)).toBe(index+1);
    await waitCandidate();
    return performance.now()-t;
  }
  await replay();
  const warm = await snapshot();
  const generations=[];
  for(let i=0;i<10;i++) {
    const elapsed=await replay();
    await page.getByText('この候補の設定・実測時間',{exact:true}).evaluate(el=>{ el.parentElement.open=true; });
    const timings=await page.getByLabel('実行時間',{exact:true}).innerText();
    generations.push({elapsed,timings,...await snapshot()});
  }
  async function cancel() {
    await page.getByLabel('Recipe JSONファイル').setInputFiles({name:'cancel.gm.json',mimeType:'application/json',buffer:largeRecipe});
    await expect(button(page,'生成開始')).toBeEnabled();
    const count=await page.evaluate(()=>window.lifecycleMeasurement.progress);
    await button(page,'生成開始').click();
    await page.waitForFunction(n=>window.lifecycleMeasurement.progress>n,count,{polling:10});
    const t=performance.now();
    await button(page,'中断').click();
    await expect(page.getByRole('status').filter({hasText:'生成を中断しました'}).first()).toBeVisible();
    await expect(page.locator('[data-room]')).toHaveCount(7);
    return performance.now()-t;
  }
  const cancellation=[];
  for(let i=0;i<10;i++) {
    const elapsed=await cancel();
    cancellation.push({elapsed,...await snapshot()});
  }
  const editors=[];
  for(let i=0;i<10;i++) {
    await replay();
    await page.getByLabel('生成Documentの保存名').fill(`Lifecycle audit ${i}`);
    const t=performance.now();
    await save.click();
    await expect(opened).toBeEnabled();
    const saveMs=performance.now()-t;
    const popup=page.waitForEvent('popup');
    await opened.click();
    const editor=await popup;
    await expect(editor.getByLabel('ダンジョン名')).toHaveValue(`Lifecycle audit ${i}`);
    await opened.click();
    assert.equal(context.pages().length,2,'same name reuses existing editor');
    const editorCdp=await context.newCDPSession(editor);
    const editHeap=(await editorCdp.send('Runtime.getHeapUsage')).usedSize;
    const mdEvent=editor.waitForEvent('popup');
    await button(editor,'Markdown').click();
    const markdown=await mdEvent;
    await markdown.locator('.CodeMirror').waitFor();
    await markdown.close();
    const pubEvent=editor.waitForEvent('popup');
    await button(editor,'出版').click();
    const publication=await pubEvent;
    await publication.locator('.publishing').waitFor();
    await publication.close();
    await editor.close();
    assert.equal(context.pages().length,1);
    editors.push({saveMs,editHeap,...await snapshot()});
  }
  const cleanup = await snapshot();
  // A new JS realm after navigation; this is not a retained-size measurement of the retired realm.
  await page.goto('/');
  await page.getByLabel('ダンジョン名').waitFor();
  const navigation = await snapshot();
  for(const row of [...generations,...cancellation,...editors]) {
    assert.equal(row.worker.live,0);
    assert.equal(row.worker.listeners,0);
    assert.equal(row.worker.created,row.worker.terminated);
  }
  await writeFile(output,JSON.stringify({browser:browser.version(),node:process.version,
    platform:`${os.platform()} ${os.release()} ${os.arch()}`,cpu:os.cpus()[0].model,ramBytes:os.totalmem(),
    conditions:{viewport:[1500,1000],headless:true,seed:'generation-ui-0',warmupGenerationRuns:2,iterations:10,gc:'Chromium CDP collectGarbage after each idle UI operation'},
    initial,warm,generations,cancellation,editors,cleanup,navigation},null,2)+'\n');
} finally {
  await browser.close();
  server.close();
}
```
