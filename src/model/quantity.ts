import {ENTITY_LIMITS} from './entity';
export interface QuantitySpec {min:number;max:number}
/** Shared existing Encounter quantity contract; storage shape is unchanged. */
export function normalizeQuantitySpec(value:unknown):QuantitySpec{
 const q=value as QuantitySpec;
 if(!q||typeof q!=='object'||Array.isArray(q)||![q.min,q.max].every(n=>Number.isSafeInteger(n)&&n>=1&&n<=ENTITY_LIMITS.quantity)||q.min>q.max)throw new Error('数量範囲は1〜1000000の整数で、最小≤最大にしてください。');
 return {min:q.min,max:q.max};
}
