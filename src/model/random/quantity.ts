import {normalizeQuantitySpec} from '../quantity';
import type {QuantitySpec} from '../quantity';
import type {RandomSource} from './contracts';
import {RandomError} from './contracts';
import {randomInt} from './sampling';
export type {QuantitySpec} from '../quantity';
export function resolveQuantity(rng:RandomSource,value:QuantitySpec):number{
 let quantity:QuantitySpec;try{quantity=normalizeQuantitySpec(value);}catch(error){throw new RandomError('INVALID_RANGE',(error as Error).message);}
 return randomInt(rng,quantity.min,quantity.max);
}
