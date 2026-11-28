import {RANDOM_LIMITS,RandomError} from './contracts';
import type {RandomSource} from './contracts';
function word(rng:RandomSource):number{
 if(typeof rng?.nextUint32!=='function')throw new RandomError('INVALID_RANDOM_SOURCE','RandomSourceが不正です。');
 const n=rng.nextUint32();if(!Number.isInteger(n)||n<0||n>0xffff_ffff)throw new RandomError('INVALID_RANDOM_SOURCE','RandomSourceはuint32を返す必要があります。');return n;
}
export function randomFloat(rng:RandomSource):number{return ((word(rng)>>>5)*67108864+(word(rng)>>>6))/9007199254740992;}
export function randomInt(rng:RandomSource,min:number,max:number):number{
 if(!Number.isSafeInteger(min)||!Number.isSafeInteger(max)||min>max)throw new RandomError('INVALID_RANGE','安全整数の最小値・最大値を指定してください。');
 const range=max-min+1;
 if(!Number.isSafeInteger(range)||range>RANDOM_LIMITS.uint32Range)throw new RandomError('INVALID_RANGE','整数抽選幅は1〜2^32の安全整数範囲で指定してください。');
 if(min===max)return min;
 const limit=Math.floor(RANDOM_LIMITS.uint32Range/range)*range;
 for(let i=0;i<RANDOM_LIMITS.retries;i++){const value=word(rng);if(value<limit)return min+value%range;}
 throw new RandomError('RANDOM_RETRY_LIMIT_EXCEEDED','整数抽選の再試行上限に達しました。');
}
export function chance(rng:RandomSource,probability:number):boolean{
 if(!Number.isFinite(probability)||probability<0||probability>1)throw new RandomError('INVALID_PROBABILITY','確率は0〜1の有限数で指定してください。');
 return probability===1||probability!==0&&randomFloat(rng)<probability;
}
export function checkCandidates(values:readonly unknown[]):void{
 if(!Array.isArray(values)||values.length>RANDOM_LIMITS.candidates)throw new RandomError('INSUFFICIENT_CANDIDATES','候補配列の形式または件数が不正です。');
}
export function checkSampleCount(count:number):void{
 if(!Number.isSafeInteger(count)||count<0||count>RANDOM_LIMITS.samples)throw new RandomError('INVALID_SAMPLE_COUNT','抽選件数は0〜100000の整数で指定してください。');
}
export function pickOne<T>(rng:RandomSource,values:readonly T[]):T{
 checkCandidates(values);if(!values.length)throw new RandomError('EMPTY_CANDIDATES','候補がありません。');return values[randomInt(rng,0,values.length-1)];
}
export function sampleWithReplacement<T>(rng:RandomSource,values:readonly T[],count:number):T[]{
 checkCandidates(values);checkSampleCount(count);if(!count)return [];if(!values.length)throw new RandomError('EMPTY_CANDIDATES','候補がありません。');
 return Array.from({length:count},()=>values[randomInt(rng,0,values.length-1)]);
}
export function sampleWithoutReplacement<T>(rng:RandomSource,values:readonly T[],count:number):T[]{
 checkCandidates(values);checkSampleCount(count);if(count>values.length)throw new RandomError('INSUFFICIENT_CANDIDATES','候補数を超えて抽選できません。');if(!count)return [];
 const pool=[...values];for(let i=0;i<count;i++){const j=randomInt(rng,i,pool.length-1);[pool[i],pool[j]]=[pool[j],pool[i]];}return pool.slice(0,count);
}
export function shuffle<T>(rng:RandomSource,values:readonly T[]):T[]{
 checkCandidates(values);const result=[...values];for(let i=result.length-1;i>0;i--){const j=randomInt(rng,0,i);[result[i],result[j]]=[result[j],result[i]];}return result;
}
