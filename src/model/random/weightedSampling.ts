import {RANDOM_LIMITS,RandomError} from './contracts';
import type {RandomSource} from './contracts';
import {randomInt,checkCandidates,checkSampleCount} from './sampling';
export interface WeightedCandidate<T>{value:T;weight:number}
function weights<T>(values:readonly WeightedCandidate<T>[]){
 checkCandidates(values);let total=0;const positive:WeightedCandidate<T>[]=[];
 for(const item of values){if(!item||!Number.isSafeInteger(item.weight)||item.weight<0||item.weight>RANDOM_LIMITS.uint32Range)throw new RandomError('INVALID_WEIGHT','重みは0〜2^32の安全整数で指定してください。');
  total+=item.weight;if(total>RANDOM_LIMITS.uint32Range)throw new RandomError('WEIGHT_SUM_OVERFLOW','合計重みは2^32までです。');if(item.weight)positive.push({value:item.value,weight:item.weight});
 }return {positive,total};
}
function draw<T>(rng:RandomSource,values:readonly WeightedCandidate<T>[],total:number):number{
 if(values.length===1)return 0;let ticket=randomInt(rng,0,total-1);for(let i=0;i<values.length;i++){if(ticket<values[i].weight)return i;ticket-=values[i].weight;}throw new RandomError('INVALID_WEIGHT','抽選区間が不正です。');
}
function requirePositive(length:number,total:number){if(!length)throw new RandomError('EMPTY_CANDIDATES','候補がありません。');if(!total)throw new RandomError('ZERO_TOTAL_WEIGHT','正の重みがありません。');}
export function weightedPick<T>(rng:RandomSource,values:readonly WeightedCandidate<T>[]):T{
 const {positive,total}=weights(values);requirePositive(values.length,total);return positive[draw(rng,positive,total)].value;
}
function multiple<T>(rng:RandomSource,values:readonly WeightedCandidate<T>[],count:number,replace:boolean):T[]{
 checkSampleCount(count);const {positive,total:initial}=weights(values);if(!count)return [];requirePositive(values.length,initial);
 if(!replace&&count>positive.length)throw new RandomError('INSUFFICIENT_CANDIDATES','正の重みを持つ候補が不足しています。');
 if(count*positive.length>RANDOM_LIMITS.weightedWork)throw new RandomError('INVALID_SAMPLE_COUNT','重み付き抽選の作業量上限を超えています。');
 const result:T[]=[];let total=initial;for(let i=0;i<count;i++){const index=draw(rng,positive,total),item=positive[index];result.push(item.value);if(!replace){total-=item.weight;positive.splice(index,1);}}return result;
}
export function weightedSampleWithReplacement<T>(rng:RandomSource,values:readonly WeightedCandidate<T>[],count:number):T[]{return multiple(rng,values,count,true);}
export function weightedSampleWithoutReplacement<T>(rng:RandomSource,values:readonly WeightedCandidate<T>[],count:number):T[]{return multiple(rng,values,count,false);}
