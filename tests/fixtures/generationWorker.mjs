import {parentPort} from 'node:worker_threads';
import {tsImport} from 'tsx/esm/api';
const {createGenerationWorkerHandler}=await tsImport('../../src/generation/worker/handler.ts',import.meta.url);
const handler=createGenerationWorkerHandler(message=>parentPort.postMessage(message));
parentPort.on('message',value=>{void handler(value);});
parentPort.postMessage({version:'dungeon-generation-worker-v1',type:'ready'});
