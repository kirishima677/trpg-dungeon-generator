// Actual source layout, including pure geometry under editor/. Type edges remain visible.
export const architectureRules = [
  {
    name: 'domain-no-framework',
    severity: 'error',
    from: { path: '^src/model/' },
    to: {
      path: '^(react|react-dom|zustand|dexie)(/|$)|node_modules/(react|react-dom|zustand|dexie)(/|$)',
    },
  },
  {
    name: 'domain-no-infrastructure',
    severity: 'error',
    from: { path: '^src/model/' },
    to: {
      path: '^src/(components|repository|db|store|generation/workspace|generation/worker)/',
    },
  },
  {
    name: 'worker-no-ui-store',
    severity: 'error',
    from: { path: '^src/generation/worker/' },
    to: { path: '^src/(store|generation/workspace|components)/' },
  },
  {
    name: 'worker-no-repository',
    severity: 'error',
    from: { path: '^src/generation/worker/' },
    to: { path: '^src/(repository|db)/' },
  },
  {
    name: 'production-no-tests',
    severity: 'error',
    from: { path: '^src/' },
    to: { path: '^(tests|e2e|tools/quality/fixtures)/' },
  },
  {
    name: 'no-unresolved',
    severity: 'error',
    from: {},
    to: { couldNotResolve: true },
  },
];
export function dependencyConfig(
  tsConfig = 'tsconfig.app.json',
  runtime = false,
) {
  return {
    forbidden: [
      ...architectureRules,
      ...(runtime
        ? [
            {
              name: 'no-runtime-cycle',
              severity: 'error',
              from: {},
              to: { circular: true },
            },
          ]
        : []),
    ],
    options: {
      doNotFollow: { path: 'node_modules' },
      exclude: { path: 'node_modules|tools/quality/fixtures' },
      tsPreCompilationDeps: runtime ? false : 'specify',
      tsConfig: { fileName: tsConfig },
      enhancedResolveOptions: {
        conditionNames: ['import', 'browser', 'default'],
        exportsFields: ['exports'],
        mainFields: ['module', 'main', 'types'],
      },
      reporterOptions: { dot: { collapsePattern: '^src/[^/]+(?:/[^/]+)?' } },
    },
  };
}
export default dependencyConfig();
