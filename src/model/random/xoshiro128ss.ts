import {RANDOM_ALGORITHM_VERSION,RandomError} from './contracts';
import type {RandomState,RandomStateSnapshot,SeededRandomSource} from './contracts';
function checkedState(value:unknown):[number,number,number,number]{
 if(!Array.isArray(value)||value.length!==4||!Array.from(value).every(n=>Number.isInteger(n)&&n>=0&&n<=0xffff_ffff)||value.every(n=>n===0))throw new RandomError('INVALID_RANDOM_STATE','乱数状態は全ゼロでない4つのuint32で指定してください。');
 return [value[0],value[1],value[2],value[3]];
}
const rotateLeft=(x:number,k:number)=>(x<<k)|(x>>>(32-k));
/** xoshiro128** 1.1: Blackman/Vigna, public-domain reference, https://prng.di.unimi.it/xoshiro128starstar.c */
export class Xoshiro128StarStar implements SeededRandomSource {
 private state:[number,number,number,number];
 constructor(state:RandomState){this.state=checkedState(state);}
 nextUint32():number{
  const s=this.state,result=Math.imul(rotateLeft(Math.imul(s[1],5),7),9)>>>0,t=s[1]<<9;
  s[2]=(s[2]^s[0])>>>0;s[3]=(s[3]^s[1])>>>0;s[1]=(s[1]^s[2])>>>0;s[0]=(s[0]^s[3])>>>0;s[2]=(s[2]^t)>>>0;s[3]=rotateLeft(s[3],11)>>>0;
  return result;
 }
 getState():RandomStateSnapshot{return {algorithmVersion:RANDOM_ALGORITHM_VERSION,state:[...this.state]};}
 restoreState(snapshot:RandomStateSnapshot):void{
  if(!snapshot||typeof snapshot!=='object')throw new RandomError('INVALID_RANDOM_STATE','乱数Snapshotが不正です。');
  if(snapshot.algorithmVersion!==RANDOM_ALGORITHM_VERSION)throw new RandomError('UNSUPPORTED_RANDOM_VERSION','未対応の乱数アルゴリズムです。');
  const state=checkedState(snapshot.state);this.state=state;
 }
 clone():Xoshiro128StarStar{return new Xoshiro128StarStar(this.state);}
}
