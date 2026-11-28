import {createRandomStreamFactory,randomInt,pickOne,weightedPick,chance,parseDiceExpression,evaluateDiceExpression} from '../../src/model/random';
export async function randomStatistics(){
 const n=120000,factory=createRandomStreamFactory('Phase3-01 statistical baseline'),result:Record<string,{observed:number[];expected:number[];chiSquared:number}>={};
 const save=(name:string,observed:number[],probabilities:number[])=>{const expected=probabilities.map(p=>p*n),chiSquared=observed.reduce((sum,v,i)=>sum+(v-expected[i])**2/expected[i],0);result[name]={observed,expected,chiSquared};};
 let rng=await factory.create(['d6']),counts=Array(6).fill(0);for(let i=0;i<n;i++)counts[randomInt(rng,1,6)-1]++;save('d6',counts,Array(6).fill(1/6));
 rng=await factory.create(['pick10']);counts=Array(10).fill(0);const values=Array.from({length:10},(_,i)=>i);for(let i=0;i<n;i++)counts[pickOne(rng,values)]++;save('pick10',counts,Array(10).fill(0.1));
 rng=await factory.create(['weighted']);counts=Array(3).fill(0);const weighted=[60,30,10].map((weight,value)=>({value,weight}));for(let i=0;i<n;i++)counts[weightedPick(rng,weighted)]++;save('weighted',counts,[0.6,0.3,0.1]);
 rng=await factory.create(['chance']);counts=[0,0];for(let i=0;i<n;i++)counts[chance(rng,0.25)?1:0]++;save('chance',counts,[0.75,0.25]);
 rng=await factory.create(['2d6']);counts=Array(11).fill(0);const dice=parseDiceExpression('2d6');for(let i=0;i<n;i++)counts[evaluateDiceExpression(rng,dice).total-2]++;save('2d6',counts,[1,2,3,4,5,6,5,4,3,2,1].map(v=>v/36));
 return {seed:factory.seed,samplesPerCase:n,cases:result};
}
