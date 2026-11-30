import { used } from "./lib";
console.log(used);
import("./lazy");
new Worker(new URL("./job.worker.ts", import.meta.url));
