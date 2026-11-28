import {RandomError} from './contracts';
import type {RandomSource} from './contracts';
import {randomInt} from './sampling';
export const DICE_LIMITS=Object.freeze({characters:256,terms:32,dice:1000,sides:1_000_000,constant:1_000_000_000});
export type DiceTerm={type:'dice';count:number;sides:number}|{type:'constant';value:number};
export interface DiceExpressionTerm {sign:1|-1;term:DiceTerm}
export interface DiceExpression {terms:readonly DiceExpressionTerm[]}
export interface DiceRollResult {total:number;terms:{sign:1|-1;subtotal:number;rolls?:number[]}[]}
const syntax=()=>new RandomError('INVALID_DICE_EXPRESSION','対応していないダイス式です。');
const limit=()=>new RandomError('DICE_LIMIT_EXCEEDED','ダイス式の上限または安全整数範囲を超えています。');
function positive(value:number,max:number){if(!Number.isInteger(value)||value<1)throw syntax();if(!Number.isSafeInteger(value)||value>max)throw limit();}
/** AST is also public input: validate/copy the whole expression before consuming randomness. */
function checked(expression:DiceExpression):DiceExpressionTerm[]{
 if(!expression||!Array.isArray(expression.terms)||!expression.terms.length)throw syntax();if(expression.terms.length>DICE_LIMITS.terms)throw limit();let totalDice=0;
 return Array.from(expression.terms,item=>{
  if(!item||(item.sign!==1&&item.sign!==-1)||!item.term)throw syntax();const term=item.term;
  if(term.type==='constant'){positive(term.value,DICE_LIMITS.constant);return {sign:item.sign,term:{type:'constant',value:term.value}};}
  if(term.type!=='dice')throw syntax();positive(term.count,DICE_LIMITS.dice);positive(term.sides,DICE_LIMITS.sides);totalDice+=term.count;if(totalDice>DICE_LIMITS.dice)throw limit();
  return {sign:item.sign,term:{type:'dice',count:term.count,sides:term.sides}};
 });
}
function bounds(terms:readonly DiceExpressionTerm[]){let min=0,max=0;for(const {sign,term}of terms){const lo=term.type==='dice'?term.count:term.value,hi=term.type==='dice'?term.count*term.sides:term.value;min+=sign===1?lo:-hi;max+=sign===1?hi:-lo;if(!Number.isSafeInteger(min)||!Number.isSafeInteger(max))throw limit();}return {min,max};}
export function parseDiceExpression(input:string):DiceExpression{
 if(typeof input!=='string'||!input.trim())throw syntax();if(input.length>DICE_LIMITS.characters)throw limit();let offset=0;const terms:DiceExpressionTerm[]=[];
 const space=()=>{while(offset<input.length&&/\s/u.test(input[offset]))offset++;};
 const integer=()=>{space();const match=/^[0-9]+/.exec(input.slice(offset));if(!match)throw syntax();offset+=match[0].length;const n=Number(match[0]);if(!Number.isSafeInteger(n))throw limit();return n;};
 let sign:1|-1=1;
 for(;;){const n=integer();space();let term:DiceTerm;
  if(input[offset]==='d'||input[offset]==='D'){offset++;term={type:'dice',count:n,sides:integer()};}else term={type:'constant',value:n};
  terms.push({sign,term});if(terms.length>DICE_LIMITS.terms)throw limit();space();if(offset===input.length)break;
  const operator=input[offset++];if(operator!=='+'&&operator!=='-')throw syntax();sign=operator==='+'?1:-1;
 }
 const expression={terms:checked({terms})};bounds(expression.terms);return expression;
}
export function getDiceExpressionBounds(expression:DiceExpression):{min:number;max:number}{return bounds(checked(expression));}
export function evaluateDiceExpression(rng:RandomSource,expression:DiceExpression):DiceRollResult{
 const terms=checked(expression);bounds(terms);let total=0;
 const results=terms.map(({sign,term})=>{let subtotal:number;let rolls:number[]|undefined;
  if(term.type==='constant')subtotal=term.value;else{rolls=Array.from({length:term.count},()=>randomInt(rng,1,term.sides));subtotal=rolls.reduce((n,v)=>n+v,0);}total+=sign*subtotal;return {sign,subtotal,...(rolls?{rolls}:{})};
 });return {total,terms:results};
}
