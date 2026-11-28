import {performance} from 'node:perf_hooks';
import {cpus} from 'node:os';
import {RANDOM_VERSION,createRandomStreamFactory,randomInt,randomFloat,chance,weightedPick,shuffle,sampleWithoutReplacement,parseDiceExpression,evaluateDiceExpression} from '../src/model/random';
import {randomStatistics} from '../tests/fixtures/randomStatistics';
async function benchmark(count:number,operation:()=>unknown|Promise<unknown>){await operation();const samples=[];for(let i=0;i<5;i++){const start=performance.now();await operation();samples.push(performance.now()-start);}const sorted=[...samples].sort((a,b)=>a-b);return {operations:count,samplesMs:samples,medianMs:sorted[2]};}
const factory=createRandomStreamFactory('Phase3-01 performance baseline'),rng=await factory.create(['benchmark']),values=Array.from({length:1000},(_,i)=>i),weighted=values.map(value=>({value,weight:1+(value%10)})),dice=parseDiceExpression('2d6+1d4+2');let checksum=0;
const timings={
 nextUint32:await benchmark(1_000_000,()=>{for(let i=0;i<1_000_000;i++)checksum^=rng.nextUint32();}),
 randomInt:await benchmark(1_000_000,()=>{for(let i=0;i<1_000_000;i++)checksum^=randomInt(rng,1,6);}),
 randomFloat:await benchmark(1_000_000,()=>{for(let i=0;i<1_000_000;i++)checksum^=randomFloat(rng)>0.5?1:0;}),
 chance:await benchmark(100_000,()=>{for(let i=0;i<100_000;i++)checksum^=chance(rng,0.25)?1:0;}),
 weighted1000:await benchmark(10_000,()=>{for(let i=0;i<10_000;i++)checksum^=weightedPick(rng,weighted);}),
 shuffle1000:await benchmark(1000,()=>{for(let i=0;i<1000;i++)checksum^=shuffle(rng,values)[0];}),
 sample100of1000:await benchmark(1000,()=>{for(let i=0;i<1000;i++)checksum^=sampleWithoutReplacement(rng,values,100)[0];}),
 initializeStreams:await benchmark(1000,async()=>{for(let i=0;i<1000;i++)checksum^=(await factory.create(['init',String(i)])).nextUint32();}),
 parseDice:await benchmark(10_000,()=>{for(let i=0;i<10_000;i++)checksum^=parseDiceExpression('2d6+1d4+2').terms.length;}),
 evaluateDice:await benchmark(100_000,()=>{for(let i=0;i<100_000;i++)checksum^=evaluateDiceExpression(rng,dice).total;}),
};
console.log(JSON.stringify({date:'2026-11-28',node:process.version,platform:process.platform,arch:process.arch,cpu:cpus()[0].model,randomVersion:RANDOM_VERSION,method:'one warm-up and five measured runs per operation; serial SHA-256 initialization; fixed seed, checksum prevents unused outputs',timings,checksum,statistics:await randomStatistics()},null,2));
