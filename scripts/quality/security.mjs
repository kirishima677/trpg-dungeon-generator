import { semgrep } from './adapters.mjs';
import { codeql } from './analyses.mjs';
import { report, read } from './core.mjs';
let baseline;
try {
  baseline = read('reports/quality/baseline/quality-baseline.json');
} catch {}
const tools = [semgrep(), codeql()];
report(tools, baseline);
if (tools.some((t) => !['success', 'findings-detected'].includes(t.status)))
  process.exitCode = 2;
