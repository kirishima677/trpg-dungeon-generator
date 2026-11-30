import { documents, markdown } from './documents.mjs';
import { report, read } from './core.mjs';
let baseline;
try {
  baseline = read('reports/quality/baseline/quality-baseline.json');
} catch {
  /* Fail closed. */
}
const output = report([markdown(), await documents()], baseline);
console.log(
  JSON.stringify({ passed: output.gate.passed, errors: output.gate.errors }),
);
if (!output.gate.passed) process.exitCode = 1;
