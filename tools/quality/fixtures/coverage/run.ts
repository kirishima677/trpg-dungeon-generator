import { partial, full } from "./source";
import { partial as aliasPartial } from "./alias";
if (partial(true) !== 1 || aliasPartial(true) !== 1 || full() !== 3) throw Error("fixture");
