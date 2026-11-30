import { a } from "./model/a";
import("./lazy");
new Worker(new URL("./job.worker.ts", import.meta.url));
console.log(a);
