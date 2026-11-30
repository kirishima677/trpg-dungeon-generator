import ts from 'typescript';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, relative } from 'node:path';
// dependency-cruiser 18 misses new Worker(new URL(...)) in the measured fixture.
// Keep this narrow supplemental edge extractor separate from the dedicated resolver.
export function workerEdges(base, paths, options) {
  const edges = [];
  for (const path of paths) {
    if (!/\.tsx?$/.test(path)) continue;
    const sf = ts.createSourceFile(
      path,
      readFileSync(resolve(base, path), 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    function visit(n) {
      if (ts.isNewExpression(n) && n.expression.getText(sf) === 'Worker') {
        const url = n.arguments?.[0];
        if (
          url &&
          ts.isNewExpression(url) &&
          url.expression.getText(sf) === 'URL' &&
          url.arguments?.[0] &&
          ts.isStringLiteralLike(url.arguments[0])
        ) {
          const specifier = url.arguments[0].text;
          const resolved = ts.resolveModuleName(
            specifier,
            resolve(base, path),
            options,
            ts.sys,
          ).resolvedModule?.resolvedFileName;
          edges.push({
            from: path,
            to: resolved
              ? relative(base, resolved).replaceAll('\\', '/')
              : null,
            specifier,
            typeOnly: false,
            dynamic: true,
            types: ['worker-url'],
            line: sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1,
            unresolved: !resolved || !existsSync(resolved),
          });
        }
      }
      ts.forEachChild(n, visit);
    }
    visit(sf);
  }
  return edges;
}
