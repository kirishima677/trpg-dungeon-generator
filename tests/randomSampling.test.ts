import assert from 'node:assert/strict';
import {test} from 'node:test';
import {RandomError,RANDOM_LIMITS,randomInt,randomFloat,chance,pickOne,sampleWithReplacement,sampleWithoutReplacement,shuffle,weightedPick,weightedSampleWithReplacement,weightedSampleWithoutReplacement,resolveQuantity} from '../src/model/random';
const code=(expected:string)=>(e:unknown)=>e instanceof RandomError&&e.code===expected;
function source(values:number[]){let calls=0;return {nextUint32(){if(calls>=values.length)throw new Error('unexpected random consumption');return values[calls++];},get calls(){return calls;}};}
test('integer rejection boundaries include width 2^32, negatives and safe integer edges',()=>{
 assert.equal(randomInt(source([0]),1,6),1);assert.equal(randomInt(source([5]),1,6),6);assert.equal(randomInt(source([0xffffffff,0]),1,6),1);
 assert.equal(randomInt(source([0xffffffff]),-2147483648,2147483647),2147483647);assert.equal(randomInt(source([0]),-4,4),-4);
 assert.equal(randomInt(source([2]),Number.MAX_SAFE_INTEGER-2,Number.MAX_SAFE_INTEGER),Number.MAX_SAFE_INTEGER);assert.equal(randomInt(source([0]),Number.MIN_SAFE_INTEGER,Number.MIN_SAFE_INTEGER+2),Number.MIN_SAFE_INTEGER);
 const rng=source([4294967291,4294967289]);assert.equal(randomInt(rng,0,9),9);assert.equal(rng.calls,2);
});
for(const [min,max]of [[2,1],[0,2**32],[NaN,1],[0,Infinity],[0.1,2],[Number.MIN_SAFE_INTEGER,Number.MAX_SAFE_INTEGER],[0,Number.MAX_SAFE_INTEGER+1]])test(`invalid range ${min}..${max} consumes nothing`,()=>{const rng=source([]);assert.throws(()=>randomInt(rng,min,max),code('INVALID_RANGE'));assert.equal(rng.calls,0);});
test('invalid RandomSource values and bounded rejection never silently bias output',()=>{
 for(const n of [-1,2**32,NaN,Infinity,1.5,'1'])assert.throws(()=>randomInt({nextUint32:()=>n as number},0,5),code('INVALID_RANDOM_SOURCE'));
 assert.throws(()=>randomFloat({} as never),code('INVALID_RANDOM_SOURCE'));let calls=0;assert.throws(()=>randomInt({nextUint32(){calls++;return 0xffffffff;}},0,9),code('RANDOM_RETRY_LIMIT_EXCEEDED'));assert.equal(calls,RANDOM_LIMITS.retries);
});
test('53-bit float uses two words, reaches zero and the exact largest value below one',()=>{
 const rng=source([0xffffffff,0xffffffff]);assert.equal(randomFloat(rng),1-2**-53);assert.equal(rng.calls,2);assert.equal(randomFloat(source([0,0])),0);
 assert.equal(chance(source([0x80000000,0]),0.5),false);assert.equal(chance(source([0,0]),0.5),true);
});
for(const p of [-1,1.01,NaN,Infinity])test(`invalid probability ${p} consumes nothing`,()=>assert.throws(()=>chance(source([]),p),code('INVALID_PROBABILITY')));
test('all deterministic cases consume zero words, zero count permits empty pools',()=>{
 const rng=source([]);assert.equal(randomInt(rng,4,4),4);assert.equal(chance(rng,0),false);assert.equal(chance(rng,1),true);assert.equal(pickOne(rng,['only']),'only');assert.equal(weightedPick(rng,[{value:'zero',weight:0},{value:'only',weight:9}]),'only');assert.equal(resolveQuantity(rng,{min:4,max:4}),4);
 assert.deepEqual(shuffle(rng,[]),[]);assert.deepEqual(shuffle(rng,[1]),[1]);for(const sample of [sampleWithReplacement,sampleWithoutReplacement])assert.deepEqual(sample(rng,[],0),[]);for(const sample of [weightedSampleWithReplacement,weightedSampleWithoutReplacement])assert.deepEqual(sample(rng,[],0),[]);assert.equal(rng.calls,0);
});
test('uniform sampling uses element positions, stable input order, partial Fisher-Yates and descending shuffle',()=>{
 const values=Object.freeze(['a','b','c']);assert.equal(pickOne(source([2]),values),'c');assert.deepEqual(sampleWithReplacement(source([2,2,0,1]),values,4),['c','c','a','b']);
 assert.deepEqual(sampleWithoutReplacement(source([2,0]),values,3),['c','b','a']);assert.deepEqual(shuffle(source([0,0]),values),['b','c','a']);assert.deepEqual(values,['a','b','c']);
 assert.deepEqual(sampleWithoutReplacement(source([0]),['same','same'],2),['same','same']);
});
for(const count of [-1,0.1,NaN,Infinity,100001])test(`invalid sample count ${count} fails before drawing`,()=>{for(const sample of [sampleWithReplacement,sampleWithoutReplacement])assert.throws(()=>sample(source([]),[1,2],count),code('INVALID_SAMPLE_COUNT'));for(const sample of [weightedSampleWithReplacement,weightedSampleWithoutReplacement])assert.throws(()=>sample(source([]),[{value:1,weight:1}],count),code('INVALID_SAMPLE_COUNT'));});
test('candidate shortages and oversized arrays reject without hidden fallback',()=>{
 assert.throws(()=>pickOne(source([]),[]),code('EMPTY_CANDIDATES'));assert.throws(()=>sampleWithReplacement(source([]),[],1),code('EMPTY_CANDIDATES'));assert.throws(()=>sampleWithoutReplacement(source([]),[1],2),code('INSUFFICIENT_CANDIDATES'));assert.throws(()=>shuffle(source([]),Array.from({length:100001})),code('INSUFFICIENT_CANDIDATES'));
});
test('weighted cumulative intervals are exact and zero weights are never selected',()=>{
 const values=Object.freeze([{value:'A',weight:60},{value:'zero',weight:0},{value:'B',weight:30},{value:'C',weight:10}].map(Object.freeze));
 for(const [ticket,expected]of [[0,'A'],[59,'A'],[60,'B'],[89,'B'],[90,'C'],[99,'C']] as const)assert.equal(weightedPick(source([ticket]),values),expected);
 assert.deepEqual(weightedSampleWithReplacement(source([99,0,60]),values,3),['C','A','B']);assert.deepEqual(weightedSampleWithoutReplacement(source([60,69]),values,3),['B','C','A']);assert.equal(values.length,4);assert.equal(values[0].weight,60);
});
for(const weight of [-1,0.5,NaN,Infinity,2**32+1,Number.MAX_SAFE_INTEGER+1])test(`invalid weight ${weight} is rejected before consumption`,()=>assert.throws(()=>weightedPick(source([]),[{value:'a',weight}]),code('INVALID_WEIGHT')));
test('weight sum limits, positive shortages and weighted work limits are explicit',()=>{
 assert.throws(()=>weightedPick(source([]),[]),code('EMPTY_CANDIDATES'));assert.throws(()=>weightedPick(source([]),[{value:1,weight:0}]),code('ZERO_TOTAL_WEIGHT'));
 assert.throws(()=>weightedPick(source([]),[{value:1,weight:2**32},{value:2,weight:1}]),code('WEIGHT_SUM_OVERFLOW'));
 assert.equal(weightedPick(source([0xffffffff]),[{value:1,weight:2**32-1},{value:2,weight:1}]),2);
 assert.throws(()=>weightedSampleWithoutReplacement(source([]),[{value:1,weight:1},{value:2,weight:0}],2),code('INSUFFICIENT_CANDIDATES'));
 assert.throws(()=>weightedSampleWithReplacement(source([]),Array.from({length:1000},(_,value)=>({value,weight:1})),10001),code('INVALID_SAMPLE_COUNT'));
});
test('quantity uses the existing Entity/Encounter range and never clamps invalid input',()=>{
 assert.equal(resolveQuantity(source([2]),{min:2,max:4}),4);assert.equal(resolveQuantity(source([999999]),{min:1,max:1000000}),1000000);
 for(const value of [{min:0,max:1},{min:2,max:1},{min:1,max:1000001},{min:1,max:1.5},null])assert.throws(()=>resolveQuantity(source([]),value as never),code('INVALID_RANGE'));
});
