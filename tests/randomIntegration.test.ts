import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync,readdirSync} from 'node:fs';
import {resolveRoomTheme} from '../src/model/roomThemeResolver';
import {resolveRoomThemeSelection,resolveContentSelection} from '../src/model/themeSelection';
import {createEntityInstance} from '../src/model/entity';
import {roomThemeFixture} from './fixtures/roomThemeFixture';
import {contentFixture} from './fixtures/entityFixture';
import {DEFAULT_PIECES} from '../src/model/pieceLibrary';
import {createRandomStreamFactory,pickOne,resolveQuantity} from '../src/model/random';
import {randomStatistics} from './fixtures/randomStatistics';
const statistics=randomStatistics();
for(const name of ['d6','pick10','weighted','chance','2d6'])test(`fixed-seed statistical sanity: ${name}`,async()=>{const metric=(await statistics).cases[name];assert.ok(metric.chiSquared<50,`${name}: chi-square ${metric.chiSquared}`);assert.equal(metric.observed.reduce((a,b)=>a+b,0),120000);});
test('existing Theme/Content Resolvers → seeded choices → quantity → Entity Factory work without UI/Store/DB',async()=>{
 const themes=[roomThemeFixture('a'),roomThemeFixture('b')],contents=[contentFixture()],before=structuredClone({themes,contents});
 async function run(){const factory=createRandomStreamFactory('古城の迷宮'),themeRng=await factory.create(['room','theme']),candidate=pickOne(themeRng,resolveRoomThemeSelection({mode:'all',includeRoomThemeIds:[],excludeRoomThemeIds:[],tags:{allOf:[],anyOf:[],noneOf:[]}},themes).candidates);
  const resolution=resolveRoomTheme({roomTheme:candidate,pieces:DEFAULT_PIECES,contents});assert.ok(resolution.pieceCandidates.length);
  const content=pickOne(await factory.create(['room','content']),resolveContentSelection(candidate.contentSelection,contents).candidates.monster),quantity=resolveQuantity(await factory.create(['room','quantity']),{min:2,max:6});
  const entity=createEntityInstance('room',content,[{id:'room'}],quantity);return {themeId:candidate.id,contentId:entity.sourceContentId,quantity:entity.quantity};
 }assert.deepEqual(await run(),await run());assert.deepEqual({themes,contents},before);
});
test('random core has no UI, Store, storage, DOM, time, network or implicit Math.random dependency',()=>{
 const dir=new URL('../src/model/random/',import.meta.url);for(const file of readdirSync(dir).filter(v=>v.endsWith('.ts'))){const text=readFileSync(new URL(file,dir),'utf8');assert.doesNotMatch(text,/from\s+['"](?:react|zustand|dexie)|(?:window|document)\.|Date\.|new Date\(|Math\.random\(|fetch\(/,file);}
});
