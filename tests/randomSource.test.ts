import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {RANDOM_VERSION,RandomError,Xoshiro128StarStar,normalizeSeed,deriveRandomState,encodeSeedInput,createRandomStreamFactory,generateRandomSeed,assertRandomVersion} from '../src/model/random';
const vectors=JSON.parse(readFileSync(new URL('./fixtures/xoshiro128ss-vectors.json',import.meta.url),'utf8'));
const code=(expected:string)=>(e:unknown)=>e instanceof RandomError&&e.code===expected;
for(const vector of vectors)test(`xoshiro128** matches independently compiled C reference for ${vector.state}`,()=>{
 const rng=new Xoshiro128StarStar(vector.state);assert.deepEqual(vector.outputs.map(()=>rng.nextUint32()),vector.outputs);
});
for(const invalid of [[0,0,0,0],[],[1,2,3],[1,2,3,4,5],[1,2,3,-1],[1,2,3,2**32],[1,2,3,1.1],[1,2,3,NaN],[1,2,3,Infinity],[1,2,3,'4'],Array(4)])test(`invalid state ${JSON.stringify(invalid)} is rejected`,()=>{
 assert.throws(()=>new Xoshiro128StarStar(invalid as never),code('INVALID_RANDOM_STATE'));
});
test('snapshots and clones are independent, JSON round trips reproduce continuation, failed restore is atomic',()=>{
 const state=[1,2,3,4] as const,rng=new Xoshiro128StarStar(state);rng.nextUint32();const snapshot=rng.getState(),clone=rng.clone();
 const expected=Array.from({length:20},()=>clone.nextUint32());assert.notDeepEqual(clone.getState(),rng.getState());rng.restoreState(JSON.parse(JSON.stringify(snapshot)));assert.deepEqual(Array.from({length:20},()=>rng.nextUint32()),expected);
 const before=rng.getState();for(const bad of [{...before,state:[0,0,0,0]},{...before,state:[1,2,3]},null]){assert.throws(()=>rng.restoreState(bad as never),code('INVALID_RANDOM_STATE'));assert.deepEqual(rng.getState(),before);}
 assert.throws(()=>rng.restoreState({...before,algorithmVersion:'old'} as never),code('UNSUPPORTED_RANDOM_VERSION'));assert.deepEqual(rng.getState(),before);
 (snapshot.state as number[])[0]=0;assert.deepEqual(rng.getState(),before);
});
test('all reproducibility versions are explicit and unknown combinations fail',()=>{
 assertRandomVersion({...RANDOM_VERSION});assert.ok(Object.isFrozen(RANDOM_VERSION));for(const key of Object.keys(RANDOM_VERSION))assert.throws(()=>assertRandomVersion({...RANDOM_VERSION,[key]:'old'}),code('UNSUPPORTED_RANDOM_VERSION'));
});
test('Unicode seed normalization preserves case, whitespace and leading zeros',()=>{
 assert.equal(normalizeSeed('か\u3099'),normalizeSeed('が'));assert.equal(normalizeSeed('e\u0301'),'é');for(const value of ['123','00123','Dungeon','dungeon',' 迷宮 ',' '])assert.equal(normalizeSeed(value),value);
 assert.equal(normalizeSeed('界'.repeat(341)).length,341);assert.equal(normalizeSeed('a'.repeat(1024)).length,1024);
});
for(const invalid of ['',null,123,'\ud800','\udc00','a\ud800b','a'.repeat(1025),'界'.repeat(342)])test(`invalid seed ${String(invalid).slice(0,12)} is rejected`,()=>assert.throws(()=>normalizeSeed(invalid as never),code('INVALID_SEED')));
test('SHA-256 framing and big-endian derivation match Node crypto, all-zero repair is fixed',async()=>{
 const bytes=encodeSeedInput('ゴブリンの地下迷宮',['room/001','selection']),reference=createHash('sha256').update(bytes).digest();
 assert.deepEqual(await deriveRandomState('ゴブリンの地下迷宮',['room/001','selection']),[0,4,8,12].map(i=>reference.readUInt32BE(i)));
 assert.equal(Buffer.from(encodeSeedInput('a',[])).toString('hex'),'747270672d64756e67656f6e2d72616e646f6d3a736565642d64657269766174696f6e2d763100000000016100000000');
 assert.deepEqual(await deriveRandomState('seed',[],async()=>new Uint8Array(32)),[0x9e3779b9,0,0,0]);await assert.rejects(deriveRandomState('seed',[],async()=>new Uint8Array(16)),code('INVALID_RANDOM_STATE'));
});
test('stream paths frame boundaries, normalize NFC, validate limits and snapshot path before asynchronous hashing',async()=>{
 assert.notDeepEqual(encodeSeedInput('seed',['room/001','selection']),encodeSeedInput('seed',['room','001/selection']));assert.notDeepEqual(encodeSeedInput('seed',[]),encodeSeedInput('seed',['']));
 assert.deepEqual(await deriveRandomState('seed',['e\u0301']),await deriveRandomState('seed',['é']));
 for(const path of [null,['x'.repeat(257)],Array(33).fill('x'),['\udc00'],Array(1)])await assert.rejects(deriveRandomState('seed',path as never),code('INVALID_STREAM_PATH'));
 assert.equal((await deriveRandomState('seed',Array(32).fill('x'.repeat(256)))).length,4);
 const path=['old'];const promise=deriveRandomState('seed',path);path[0]='new';assert.deepEqual(await promise,await deriveRandomState('seed',['old']));
});
test('same seeds repeat, different seeds/paths differ and stream creation/consumption order never couples stages',async()=>{
 const factory=createRandomStreamFactory('ancient-castle'),other=createRandomStreamFactory('ancient-castle'),graph=await factory.create(['graph']),encounter=await factory.create(['encounter','room-001','selection']);
 const expected=Array.from({length:50},()=>graph.nextUint32());for(let i=0;i<10000;i++)encounter.nextUint32();await factory.create(['treasure']);
 const extra=await other.create(['encounter','room-001','selection']);for(let i=0;i<500;i++)extra.nextUint32();const graph2=await other.create(['graph']);assert.deepEqual(Array.from({length:50},()=>graph2.nextUint32()),expected);
 const fresh=await factory.create(['graph']);assert.deepEqual(Array.from({length:50},()=>fresh.nextUint32()),expected);
 assert.notDeepEqual(await deriveRandomState('00123'),await deriveRandomState('123'));assert.notDeepEqual(await deriveRandomState('seed',['a']),await deriveRandomState('seed',['b']));
 assert.notDeepEqual(await deriveRandomState('A'),await deriveRandomState('a'));assert.notDeepEqual(await deriveRandomState('seed'),await deriveRandomState(' seed'));
});
test('automatic seed generation uses exactly 16 explicit crypto bytes and never falls back',()=>{
 let size=0;const seed=generateRandomSeed({getRandomValues:((buffer:Uint8Array)=>{size=buffer.length;buffer.set(Array.from({length:16},(_,i)=>i));return buffer;}) as Crypto['getRandomValues']});assert.equal(size,16);assert.equal(seed,'000102030405060708090a0b0c0d0e0f');assert.equal(normalizeSeed(generateRandomSeed()).length,32);
 assert.throws(()=>generateRandomSeed(null as never),code('RANDOM_PLATFORM_UNAVAILABLE'));
});

test('seed framing, NFC and initial states match independently generated Python SHA-256 golden vectors',async()=>{
 const golden=JSON.parse(readFileSync(new URL('./fixtures/random-seed-vectors.json',import.meta.url),'utf8'));
 for(const vector of golden){assert.equal(Buffer.from(encodeSeedInput(vector.seed,vector.path)).toString('hex'),vector.encodedHex);assert.deepEqual(await deriveRandomState(vector.seed,vector.path),vector.state);}
});
