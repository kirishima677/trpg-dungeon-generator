// Audit-only loader: instrument authored TS before lowering TS/JSX. No esbuild helpers become coverage functions.
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isMainThread, threadId } from 'node:worker_threads';
import instrument from 'istanbul-lib-instrument';
const { createInstrumenter } = instrument;
import { transformSync } from 'esbuild';

const base = resolve(process.env.QUALITY_COVERAGE_SOURCE || 'src');
const raw = resolve(
  process.env.QUALITY_COVERAGE_RAW ||
    'node_modules/.cache/quality/istanbul-raw',
);
registerHooks({
  load(url, context, nextLoad) {
    if (url.startsWith('file:')) {
      const path = fileURLToPath(new URL(url));
      if (
        path.startsWith(base + '/') &&
        /\.tsx?$/.test(path) &&
        !path.endsWith('.d.ts')
      ) {
        const text = readFileSync(path, 'utf8');
        const instrumenter = createInstrumenter({
          esModules: true,
          compact: false,
          parserPlugins: [
            'typescript',
            ...(path.endsWith('.tsx') ? ['jsx'] : []),
          ],
        });
        const instrumented = instrumenter.instrumentSync(text, path);
        const code = transformSync(instrumented, {
          loader: path.endsWith('.tsx') ? 'tsx' : 'ts',
          format: 'esm',
          target: 'es2023',
          jsx: 'automatic',
          sourcemap: 'inline',
          sourcefile: path,
          keepNames: false,
        });
        return { format: 'module', source: code.code, shortCircuit: true };
      }
    }
    return nextLoad(url, context);
  },
});
process.once('exit', () => {
  mkdirSync(raw, { recursive: true });
  writeFileSync(
    resolve(raw, `${process.pid}-${isMainThread ? 'main' : threadId}.json`),
    JSON.stringify(globalThis.__coverage__ ?? {}),
  );
});
