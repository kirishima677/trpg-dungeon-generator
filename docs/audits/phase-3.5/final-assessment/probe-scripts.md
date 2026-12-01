# 比較と容量測定のコード

[再現手順](reproduction.md)に従い、各コード片を指定の一時パスへ保存する。計測専用で、製品や日常のquality gateには組み込まない。

## harmonized.mjs

```js
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const repo = process.cwd();
const require = createRequire(repo+'/package.json');
const { ESLint } = require('eslint');
const { qualityConfig } = await import(pathToFileURL(repo+'/eslint.config.mjs'));
const { complexityMetricOutput, summarizeComplexity, compareComplexity } = await import(pathToFileURL(repo+'/scripts/quality/complexityMetrics.ts'));
const [initial, final, output] = process.argv.slice(2);
const tool = new ESLint({overrideConfigFile:true,overrideConfig:qualityConfig({metrics:true,project:false})});
const git = (...args) => execFileSync('git',args,{encoding:'utf8',maxBuffer:32*1024*1024});
const js = /\.(?:tsx?|[cm]?js)$/;
const fileScopes = {
  domain:p=>p.startsWith('src/model/'),
  validator:p=>/^src\/model\/generation\/(?:.*\/)?(?:validation|preflight)(?:\/|\.ts$)/.test(p),
  react:p=>p.startsWith('src/components/')||/^src\/(?:App|main)\.tsx$/.test(p),
  zustand:p=>p.startsWith('src/store/')||p==='src/generation/workspace/store.ts',
  worker:p=>p.startsWith('src/generation/worker/'),
  fixture:p=>p.startsWith('tests/fixtures/'),
};
const results={};
for(const ref of [initial,final]){
 const entries=git('ls-tree','-r',ref).trim().split('\n').map(row=>row.split('\t')).filter(([,p])=>p&&js.test(p)&&!p.startsWith('tools/quality/fixtures/'));
 const messages=[], sourceBlobHashes={};
 for(const [meta,path] of entries) {
  const sha=meta.split(' ')[2], source=git('cat-file','blob',sha);
  const [result]=await tool.lintText(source,{filePath:path,warnIgnored:false});
  assert.ok(result && !result.fatalErrorCount, `Parser or scope failed: ${ref} ${path} ${JSON.stringify(result?.messages)}`);
  sourceBlobHashes[path]=sha;
  messages.push(...result.messages.map(m=>({...m,path})));
 }
 const rows=complexityMetricOutput(messages);
 const extraScopes=Object.fromEntries(Object.entries(fileScopes).map(([name,include])=> {
  const population={cyclomatic:rows.cyclomatic.filter(r=>include(r.path)),cognitiveAboveZero:rows.cognitiveAboveZero.filter(r=>include(r.path))};
  const projected={cyclomatic:population.cyclomatic.map(r=>({...r,path:'src/'+r.path})),cognitiveAboveZero:population.cognitiveAboveZero.map(r=>({...r,path:'src/'+r.path}))};
  return [name,{inputFiles:entries.filter(([,p])=>include(p)).length,...summarizeComplexity(projected).scopes.production}];
 }));
 results[ref]={inputFiles:entries.length,sourceBlobHashes,rows,extraScopes};
}
const a=results[initial],b=results[final];
const unchanged=new Set(Object.entries(a.sourceBlobHashes).filter(([p,h])=>p.startsWith('src/')&&b.sourceBlobHashes[p]===h).map(([p])=>p));
const pick=(rows,condition)=>({cyclomatic:rows.cyclomatic.filter(x=>condition(x.path)),cognitiveAboveZero:rows.cognitiveAboveZero.filter(x=>condition(x.path))});
const unchangedA=pick(a.rows,p=>unchanged.has(p)), unchangedB=pick(b.rows,p=>unchanged.has(p));
assert.deepEqual(unchangedA,unchangedB);
writeFileSync(output,JSON.stringify({schemaVersion:1,initial,final,equipmentRef:git('rev-parse','HEAD').trim(),method:'immutable Git UTF-8 blobs, current ESLint config with parser project:false; own-function rules are syntax only, same path filters',
  inputs:{initial:a.inputFiles,final:b.inputFiles}, scopes:{initial:{...a.rows.summary.scopes,...a.extraScopes},final:{...b.rows.summary.scopes,...b.extraScopes}},
  full:compareComplexity(a.rows,b.rows), fixedUnchangedSource:{files:unchanged.size,...summarizeComplexity(unchangedA).scopes.production},
  changedSource:{initial:summarizeComplexity(pick(a.rows,p=>!unchanged.has(p))).scopes.production,final:summarizeComplexity(pick(b.rows,p=>!unchanged.has(p))).scopes.production}},null,2)+'\n');
writeFileSync(output+'.raw',JSON.stringify(results));
console.log('Harmonized comparison complete',a.rows.summary.scopes.production.cyclomatic.count,b.rows.summary.scopes.production.cyclomatic.count);
```

## candidates.mts

```typescript
import { writeFile } from 'node:fs/promises';
import { bareExplorationInput } from '../../../../tests/fixtures/scenarioFixture';
import { integratedContext } from '../../../../tests/fixtures/integratedGenerationFixture';
import { buildRecipeExport } from '../../../../src/model/generation/recipe';
import { generateDungeonCandidate } from '../../../../src/application/generation/generationService';
import { canonicalSerialize } from '../../../../src/model/generation/canonical';

const rows = [];
for (const rooms of [1,10,40,100,200]) {
  const input = await bareExplorationInput();
  const p = input.profileSnapshot;
  Object.assign(p.scale, {roomCount:{min:rooms,max:rooms}, maxMapWidthCells:512,maxMapHeightCells:512});
  Object.assign(p.topology, {style:'linear',maxRoomDegree:2,additionalConnectionCount:{min:0,max:0}});
  p.limits.maxTotalWorkUnits=10_000_000;
  const seed='phase08-linear-'+rooms;
  const {recipe}=await integratedContext(input,seed);
  await writeFile(`/private/tmp/phase08/recipe-${rooms}.json`,JSON.stringify(await buildRecipeExport(recipe)));
  const begin=performance.now();
  const result=await generateDungeonCandidate(recipe);
  const report=result.status==='success'?result.candidate.report:result.report;
  const row={rooms,seed,topology:'linear',status:result.status, elapsedMs:performance.now()-begin,work:report.budget.used,
    payloadBytes:Buffer.byteLength(canonicalSerialize(result)), lastStage:report.stages.at(-1)?.stage??null,
    diagnostics:report.diagnostics.filter(d=>d.severity==='error').map(d=>d.code)};
  rows.push(row);
  console.log(JSON.stringify(row));
}
await writeFile('/private/tmp/phase08/candidates.json',JSON.stringify(rows,null,2)+'\n');
```

## sizes.mts

```typescript
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { parseWorkerMessage, WORKER_PROTOCOL } from '../../../../src/generation/worker/protocol';
import { restoreGeneratedDungeonCandidate, generateDungeonCandidate } from '../../../../src/application/generation/generationService';
import { assertDungeonDocument } from '../../../../src/model/dungeonValidation';
import { canonicalSerialize } from '../../../../src/model/generation/canonical';
import { generationContent } from '../../../../tests/fixtures/encounterGenerationFixture';
import { bareExplorationInput } from '../../../../tests/fixtures/scenarioFixture';
import { integratedContext } from '../../../../tests/fixtures/integratedGenerationFixture';
import { buildRecipeExport } from '../../../../src/model/generation/recipe';

const limit=32*1024*1024;
const overhead=Buffer.byteLength(JSON.stringify({status:'success',candidate:{padding:''}}));
const boundary=[];
for (const target of [limit-1,limit,limit+1]) {
  const candidate={padding:'x'.repeat(target-overhead)};
  const packet={version:WORKER_PROTOCOL,type:'result',jobId:'boundary',elapsedMs:0,result:{status:'success',candidate}};
  const measure=Buffer.byteLength(JSON.stringify(packet.result));
  assert.equal(measure,target);
  let protocol='accept', rejection=null;
  try { parseWorkerMessage(packet); } catch (err) { protocol='reject'; rejection=String(err); }
  assert.equal(protocol,target>limit?'reject':'accept');
  if (protocol==='accept') await assert.rejects(restoreGeneratedDungeonCandidate(candidate),/生成候補の形式/);
  boundary.push({target,protocol,rejection,semantic:protocol==='accept'?'reject non-candidate shape':'not reached'});
}
const input=await bareExplorationInput();
input.contents=Array.from({length:190},(_,i)=>({...generationContent('object',`catalog-asset-${i}`),gmNotes:'x'.repeat(100_000)}));
input.profileSnapshot.limits.maxTotalWorkUnits=10_000_000;
const sample={records:190,perRecordMarkdownChars:100_000,seed:'phase08-catalog-190', status:null, recipeBytes:null, resultBytes:null, restored:null, error:null};
try {
  const {recipe}=await integratedContext(input,sample.seed);
  const file=JSON.stringify(await buildRecipeExport(recipe));
  sample.recipeBytes=Buffer.byteLength(file);
  await writeFile('/private/tmp/phase08/recipe-catalog.json',file);
  const result=await generateDungeonCandidate(recipe);
  sample.status=result.status;
  sample.resultBytes=Buffer.byteLength(canonicalSerialize(result));
  if(result.status==='success'){
    const restored=await restoreGeneratedDungeonCandidate(structuredClone(result.candidate));
    sample.restored=assertDungeonDocument(restored.document).rooms.length;
  }
} catch(error){ sample.error=String(error); }
await writeFile('/private/tmp/phase08/sizes.json',JSON.stringify({limit,method:'Node protocol byte boundary and genuine large catalog generation, synthetic ASCII data',boundary,sample},null,2)+'\n');
console.log(sample);
```

## browser-probe.mjs

```js
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve, extname, join } from 'node:path';
import assert from 'node:assert/strict';
const require=createRequire(process.cwd()+'/package.json');
const {chromium,expect}=require('@playwright/test');
const [dist,inputs,output]=process.argv.slice(2);
const base=resolve(dist);
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};
const server=createServer(async (req,res)=>{
 const path=new URL(req.url,'http://127.0.0.1').pathname;
 const file=resolve(base,'.'+(path==='/'?'/index.html':path));
 if(!file.startsWith(base+'/')){res.writeHead(404).end();return;}
 try{res.writeHead(200,{'Content-Type':types[extname(file)]??'application/octet-stream'}).end(await readFile(file));}
 catch{res.end();}
});
await new Promise((ok,bad)=>{server.on('error',bad);server.listen(0,'127.0.0.1',ok);});
const browser=await chromium.launch();
try {
 const context=await browser.newContext({baseURL:'http://127.0.0.1:'+server.address().port,viewport:{width:1500,height:1000}});
 await context.addInitScript(()=>{
  const Native=window.Worker, audit={jobs:[],longTasks:[]};
  window.auditPhase08=audit;
  if(PerformanceObserver.supportedEntryTypes.includes('longtask')){
   const observer=new PerformanceObserver(list=>audit.longTasks.push(...list.getEntries().map(e=>e.duration)));
   observer.observe({type:'longtask',buffered:true});
  }
  window.Worker=class extends Native{
   constructor(...args){
    super(...args);
    this.stats={ordinal:audit.jobs.length+1,startSent:0,ready:0,progress:0,result:null,terminated:0,latestWork:null};
    audit.jobs.push(this.stats);
    super.addEventListener('message',ev=>{
     const m=ev.data;
     if(m?.type==='ready')this.stats.ready++;
     if(m?.type==='progress'){this.stats.progress++;this.stats.latestWork=m.progress.workUnits;}
     if(m?.type==='result'||m?.type==='error')this.stats.result=m.result?.status??m.code;
    });
   }
   postMessage(...args){if(args[0]?.type==='start')this.stats.startSent++;return super.postMessage(...args);}
   terminate(){this.stats.terminated++;return super.terminate();}
  };
 });
 const page=await context.newPage();
 const pageErrors=[];
 page.on('pageerror',e=>pageErrors.push(e.message));
 const cdp=await context.newCDPSession(page);
 const heapSupport=[];
 const awaitingHeap=[];
 page.on('worker',worker=>{
  const sample=(async()=>{
   try{
    const t=await cdp.send('Target.getTargets');
    const match=t.targetInfos.find(x=>x.type==='worker' && x.url===worker.url());
    const observation={workerTarget:!!match,workerCdPHeap:null,workerPerformanceMemory:null,reason:null};
    if(match){
     try {
      // Nested CDP protocol when available. Flat sessions are not exposed for Worker by Playwright's API.
      const session=await cdp.send('Target.attachToTarget',{targetId:match.targetId,flatten:false});
      const id=1;
      let remove=()=>{};
      const response=new Promise(resolve=>{
       const listener=ev=>{
        const msg=JSON.parse(ev.message);
        if(ev.sessionId===session.sessionId && msg.id===id)resolve(msg);
       };
       remove=()=>cdp.off('Target.receivedMessageFromTarget',listener);
       cdp.on('Target.receivedMessageFromTarget',listener);
      });
      try{
       await cdp.send('Target.sendMessageToTarget',{sessionId:session.sessionId,message:JSON.stringify({id,method:'Runtime.getHeapUsage'})});
       const msg=await Promise.race([response,new Promise(resolve=>setTimeout(()=>resolve(null),1500))]);
       observation.workerCdPHeap=msg?.result??null;
       observation.reason=msg?.error?.message??(msg?'':'target closed or sampling deadline');
      }finally{
       remove();
       await cdp.send('Target.detachFromTarget',{sessionId:session.sessionId}).catch(()=>{});
      }
     }catch(e){observation.reason=String(e);}
    }
    observation.workerPerformanceMemory=await Promise.race([
     worker.evaluate(()=>globalThis.performance?.memory?.usedJSHeapSize??null).catch(()=>null),
     new Promise(resolve=>setTimeout(()=>resolve(null),1500)),
    ]);
    heapSupport.push(observation);
   }catch(e){heapSupport.push({reason:String(e)});}
  })();
  awaitingHeap.push(sample);
 });
 await page.goto('/?generation=1');
 const button=name=>page.getByRole('button',{name,exact:true});
 const results=[];
 const sizes=['1','10','40','100','200','catalog','40'];
 let expectedRooms=0;
 for(const size of sizes){
  const blob=await readFile(join(inputs,'recipe-'+size+'.json'));
  await page.getByLabel('Recipe JSONファイル').setInputFiles({name:'recipe.gm.json',mimeType:'application/json',buffer:blob});
  const start=button('生成開始');
  await expect(start).toBeEnabled();
  const idx=await page.evaluate(()=>window.auditPhase08.jobs.length);
  const before=performance.now();
  await start.click();
  await expect.poll(()=>page.evaluate(i=>window.auditPhase08.jobs[i]?.terminated??0,idx)).toBe(1);
  const job=await page.evaluate(i=>window.auditPhase08.jobs[i],idx);
  const expected=['100','200'].includes(size)?'budget-exceeded':'success';
  assert.equal(job.result,expected,JSON.stringify(job));
  let timings=null;
  if(expected==='success'){
   expectedRooms=size==='catalog'?1:Number(size);
   await expect(button('この候補を新規保存')).toBeEnabled();
   await page.getByText('この候補の設定・実測時間',{exact:true}).evaluate(el=>{el.parentElement.open=true;});
   timings=await page.getByLabel('実行時間',{exact:true}).innerText();
  }else{
   await expect(page.getByText('処理を完了できませんでした',{exact:true})).toBeVisible();
   await expect(button('この候補を新規保存')).toBeEnabled();
  }
  await expect(page.locator('[data-room]')).toHaveCount(expectedRooms);
  const used=await cdp.send('Runtime.getHeapUsage');
  results.push({size,recipeExportBytes:blob.length,job,shownRooms:expectedRooms,clickToObservedMs:performance.now()-before,timings,
    pageRendererHeapUsedBytes:used.usedSize});
 }
 await page.getByLabel('生成Documentの保存名').fill('Phase 3.5-08 40-room audit');
 const start=performance.now();
 await button('この候補を新規保存').click();
 await expect(button('編集画面で開く')).toBeEnabled();
 const saveMs=performance.now()-start;
 const popup=page.waitForEvent('popup');
 await button('編集画面で開く').click();
 const editor=await popup;
 await expect(editor.getByLabel('ダンジョン名')).toHaveValue('Phase 3.5-08 40-room audit');
 await editor.close();
 await Promise.all(awaitingHeap);
 assert.deepEqual(pageErrors,[],pageErrors.join('\n'));
 const longTasks=await page.evaluate(()=>window.auditPhase08.longTasks);
 await writeFile(output,JSON.stringify({browser:browser.version(),scope:'real production Worker and UI, observational node-side click timers, no per-phase clone/React estimates',
 results,saveMs,savedRooms:40,heapSupport,longTasks,pageErrors},null,2)+'\n');
}finally{await browser.close();server.close();}
```
