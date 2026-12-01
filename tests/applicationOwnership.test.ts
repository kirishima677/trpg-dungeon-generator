import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import ts from 'typescript';

test('completed phase and session views reject mutations while origin owners can still write', () => {
  const config = ts.readConfigFile('tsconfig.app.json', ts.sys.readFile);
  assert.equal(config.error, undefined);
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, process.cwd());
  const options: ts.CompilerOptions = { ...parsed.options, types: ['node', 'vite/client'], noEmit: true, incremental: false };
  delete options.tsBuildInfoFile;
  for (const name of ['positive', 'negative']) {
    const file = path.resolve(`tools/quality/fixtures/readonly-contracts/${name}.ts`);
    const program = ts.createProgram([file], options);
    const errors = ts.getPreEmitDiagnostics(program).filter(diagnostic => diagnostic.category === ts.DiagnosticCategory.Error);
    assert.ok(errors.every(diagnostic => diagnostic.file?.fileName === file), ts.formatDiagnostics(errors, {
      getCanonicalFileName: value => value, getCurrentDirectory: process.cwd, getNewLine: () => '\n',
    }));
    assert.deepEqual(errors.map(diagnostic => diagnostic.code).sort(), name === 'positive' ? [] : [2339, 2339, 2339, 2540, 2540, 2540]);
  }
});
