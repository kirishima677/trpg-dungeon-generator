import {RANDOM_LIMITS,RandomError} from './contracts';
import type {RandomState,SeededRandomSource} from './contracts';
import {Xoshiro128StarStar} from './xoshiro128ss';
export type RandomStreamPath=readonly string[];
export type Sha256=(input:Uint8Array)=>Promise<Uint8Array>;
const encoder=new TextEncoder();
function wellFormed(value:string){
 for(let i=0;i<value.length;i++){const unit=value.charCodeAt(i);if(unit>=0xd800&&unit<=0xdbff){const low=value.charCodeAt(++i);if(!(low>=0xdc00&&low<=0xdfff))return false;}else if(unit>=0xdc00&&unit<=0xdfff)return false;}return true;
}
function textBytes(value:unknown,max:number,code:'INVALID_SEED'|'INVALID_STREAM_PATH',empty:boolean):{text:string;bytes:Uint8Array}{
 if(typeof value!=='string'||!wellFormed(value)||(!empty&&!value.length)||value.length>max*2)throw new RandomError(code,'シードまたはストリーム名の文字列が不正です。');
 const text=value.normalize('NFC'),bytes=encoder.encode(text);if(bytes.length>max)throw new RandomError(code,`UTF-8で${max}バイト以内にしてください。`);return {text,bytes};
}
export function normalizeSeed(seed:string):string{return textBytes(seed,RANDOM_LIMITS.seedBytes,'INVALID_SEED',false).text;}
/** Domain-separated, length-prefixed UTF-8 fields; every length/count is big-endian uint32. */
export function encodeSeedInput(seed:string,path:RandomStreamPath=[]):Uint8Array{
 const root=textBytes(seed,RANDOM_LIMITS.seedBytes,'INVALID_SEED',false).bytes;
 if(!Array.isArray(path)||path.length>RANDOM_LIMITS.pathSegments)throw new RandomError('INVALID_STREAM_PATH','ストリームの階層数が上限を超えています。');
 const segments=Array.from(path,v=>textBytes(v,RANDOM_LIMITS.pathSegmentBytes,'INVALID_STREAM_PATH',true).bytes);
 if(segments.reduce((n,b)=>n+b.length,0)>RANDOM_LIMITS.pathBytes)throw new RandomError('INVALID_STREAM_PATH','ストリーム名の合計サイズが上限を超えています。');
 const header=encoder.encode('trpg-dungeon-random:seed-derivation-v1\0'),input=new Uint8Array(header.length+4+root.length+4+segments.reduce((n,b)=>n+4+b.length,0)),view=new DataView(input.buffer);let offset=header.length;input.set(header);
 const append=(bytes:Uint8Array)=>{view.setUint32(offset,bytes.length,false);offset+=4;input.set(bytes,offset);offset+=bytes.length;};
 append(root);view.setUint32(offset,segments.length,false);offset+=4;segments.forEach(append);return input;
}
/** Platform adapter, used only while initializing streams. No DOM or Node-only imports. */
export async function sha256(input:Uint8Array):Promise<Uint8Array>{
 if(!globalThis.crypto?.subtle)throw new RandomError('RANDOM_PLATFORM_UNAVAILABLE','SHA-256を利用できません。');
 return new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',new Uint8Array(input)));
}
export async function deriveRandomState(seed:string,path:RandomStreamPath=[],digest:Sha256=sha256):Promise<RandomState>{
 const bytes=await digest(encodeSeedInput(seed,path));if(!(bytes instanceof Uint8Array)||bytes.byteLength!==32)throw new RandomError('INVALID_RANDOM_STATE','SHA-256は32バイトの結果が必要です。');
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),state:[number,number,number,number]=[0,4,8,12].map(i=>view.getUint32(i,false)) as [number,number,number,number];
 if(state.every(n=>n===0))state[0]=0x9e3779b9;return state;
}
export interface RandomStreamFactory {readonly seed:string;create(path:RandomStreamPath):Promise<SeededRandomSource>}
export function createRandomStreamFactory(seed:string,digest:Sha256=sha256):RandomStreamFactory{
 const root=normalizeSeed(seed);return Object.freeze({seed:root,async create(path:RandomStreamPath){return new Xoshiro128StarStar(await deriveRandomState(root,path,digest));}});
}
/** Explicitly nondeterministic: never called implicitly by stream creation. */
export function generateRandomSeed(cryptoProvider:Pick<Crypto,'getRandomValues'>|undefined=globalThis.crypto):string{
 if(typeof cryptoProvider?.getRandomValues!=='function')throw new RandomError('RANDOM_PLATFORM_UNAVAILABLE','安全なシード生成機能を利用できません。');
 const bytes=new Uint8Array(16);cryptoProvider.getRandomValues(bytes);return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
}
