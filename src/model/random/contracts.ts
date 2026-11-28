export const RANDOM_VERSION = Object.freeze({algorithm:'xoshiro128ss-v1',seedDerivation:'seed-derivation-v1',sampling:'sampling-v1'} as const);
export type RandomVersion = typeof RANDOM_VERSION;
export const RANDOM_ALGORITHM_VERSION = RANDOM_VERSION.algorithm;
export const RANDOM_LIMITS = Object.freeze({seedBytes:1024,pathSegments:32,pathSegmentBytes:256,pathBytes:8192,candidates:100_000,samples:100_000,weightedWork:10_000_000,retries:128,uint32Range:0x1_0000_0000});
export type RandomErrorCode = 'INVALID_SEED'|'INVALID_STREAM_PATH'|'INVALID_RANDOM_STATE'|'UNSUPPORTED_RANDOM_VERSION'|'INVALID_RANDOM_SOURCE'|'RANDOM_PLATFORM_UNAVAILABLE'|'INVALID_RANGE'|'INVALID_PROBABILITY'|'EMPTY_CANDIDATES'|'INVALID_SAMPLE_COUNT'|'INVALID_WEIGHT'|'WEIGHT_SUM_OVERFLOW'|'ZERO_TOTAL_WEIGHT'|'INSUFFICIENT_CANDIDATES'|'INVALID_DICE_EXPRESSION'|'DICE_LIMIT_EXCEEDED'|'RANDOM_RETRY_LIMIT_EXCEEDED';
export class RandomError extends Error {
 readonly code:RandomErrorCode;
 constructor(code:RandomErrorCode,message:string){super(message);this.name='RandomError';this.code=code;}
}
export interface RandomSource {nextUint32():number}
export type RandomState = readonly [number,number,number,number];
export interface RandomStateSnapshot {algorithmVersion:typeof RANDOM_ALGORITHM_VERSION;state:RandomState}
export interface SeededRandomSource extends RandomSource {getState():RandomStateSnapshot;restoreState(snapshot:RandomStateSnapshot):void;clone():SeededRandomSource}
export function assertRandomVersion(value:unknown):asserts value is RandomVersion {
 const v=value as RandomVersion;
 if(!v||v.algorithm!==RANDOM_VERSION.algorithm||v.seedDerivation!==RANDOM_VERSION.seedDerivation||v.sampling!==RANDOM_VERSION.sampling)throw new RandomError('UNSUPPORTED_RANDOM_VERSION','未対応の乱数仕様です。');
}
