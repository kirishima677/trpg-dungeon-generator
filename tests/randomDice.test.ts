import assert from 'node:assert/strict';
import {test} from 'node:test';
import {RandomError,parseDiceExpression,getDiceExpressionBounds,evaluateDiceExpression} from '../src/model/random';
const code=(expected:string)=>(e:unknown)=>e instanceof RandomError&&e.code===expected;
const never={nextUint32(){throw new Error('unexpected random consumption');}};
for(const [text,min,max]of [['1d6',1,6],['2d6',2,12],['1d20',1,20],['2D6 + 3',5,15],['3d8-2',1,22],['2d6-1d4',-2,11],['2d6+1d4+2',5,18],['10',10,10],[' 2 d 6 \n + 3 ',5,15],['1d1-1',0,0]] as const)test(`dice bounds ${text} → ${min}..${max}`,()=>assert.deepEqual(getDiceExpressionBounds(parseDiceExpression(text)),{min,max}));
test('evaluation returns individual rolls, signed totals, and leaves AST untouched',()=>{
 const expression=parseDiceExpression('2d6-1d4+2'),before=structuredClone(expression),values=[2,3,3];let index=0;
 assert.deepEqual(evaluateDiceExpression({nextUint32:()=>values[index++]},expression),{total:5,terms:[{sign:1,subtotal:7,rolls:[3,4]},{sign:-1,subtotal:4,rolls:[4]},{sign:1,subtotal:2}]});assert.deepEqual(expression,before);assert.equal(index,3);
 assert.equal(evaluateDiceExpression({nextUint32:()=>0},parseDiceExpression('1d1-3')).total,-2);
 assert.equal(evaluateDiceExpression(never,parseDiceExpression('10-3+2')).total,9);assert.equal(evaluateDiceExpression(never,parseDiceExpression('4d1')).total,4);
});
for(const text of ['', '0','0d6','1d0','d20','-1','+2','1d6+','1d6 junk','4d6kh3','2d20kl1','1d6!','1d6*2','(2d6+3)*2','floor(1d6/2)','1 0','1d6;globalThis.pwned=true','1d6+alert(1)','1d6+-1','1e2','2.5d6'])test(`reject unsupported dice syntax ${JSON.stringify(text)}`,()=>assert.throws(()=>parseDiceExpression(text),code('INVALID_DICE_EXPRESSION')));
for(const text of ['1001d6','1d1000001','1000000001','999999999999999999999','500d6+501d6','1+'.repeat(32)+'1',' '.repeat(256)+'1'])test(`reject dice limit ${text.slice(0,30)}`,()=>assert.throws(()=>parseDiceExpression(text),code('DICE_LIMIT_EXCEEDED')));
test('all dice limits are inclusive, public ASTs are fully validated before any draws',()=>{
 assert.deepEqual(getDiceExpressionBounds(parseDiceExpression('1000d1000000')),{min:1000,max:1000000000});assert.equal(evaluateDiceExpression(never,parseDiceExpression('1000000000')).total,1000000000);
 const valid={sign:1 as const,term:{type:'dice' as const,count:1,sides:6}};
 for(const expression of [{terms:[valid,{sign:0,term:{type:'constant',value:1}}]},{terms:[valid,{sign:1,term:{type:'dice',count:0,sides:6}}]},{terms:Array(2)},null])assert.throws(()=>evaluateDiceExpression(never,expression as never),code('INVALID_DICE_EXPRESSION'));
 assert.throws(()=>getDiceExpressionBounds({terms:[{sign:1,term:{type:'constant',value:Number.MAX_SAFE_INTEGER+1}}]}),code('DICE_LIMIT_EXCEEDED'));
});
