import tseslint from 'typescript-eslint';
import hooks from 'eslint-plugin-react-hooks';
import sonarjs from 'eslint-plugin-sonarjs';

export function qualityConfig({
  project = './tsconfig.quality.json',
  metrics = false,
  fixture = false,
} = {}) {
  return [
    {
      ignores: [
        'node_modules/**',
        'dist/**',
        'reports/**',
        'test-results/**',
        'playwright-report/**',
        ...(!fixture ? ['tools/quality/fixtures/**'] : []),
      ],
    },
    {
      files: ['**/*.{ts,tsx,js,mjs}'],
      languageOptions: {
        parser: tseslint.parser,
        parserOptions: {
          project,
          tsconfigRootDir: process.cwd(),
          ecmaFeatures: { jsx: true },
        },
      },
      plugins: {
        '@typescript-eslint': tseslint.plugin,
        'react-hooks': hooks,
        sonarjs,
      },
      rules: metrics
        ? {
            complexity: ['error', { max: 0, variant: 'classic' }],
            'sonarjs/cognitive-complexity': ['error', 0],
            'sonarjs/no-identical-functions': 'warn',
            'sonarjs/no-duplicated-branches': 'warn',
          }
        : {
            '@typescript-eslint/no-floating-promises': [
              'error',
              {
                allowForKnownSafeCalls: [
                  {
                    from: 'package',
                    name: [
                      'test',
                      'it',
                      'describe',
                      'before',
                      'after',
                      'beforeEach',
                      'afterEach',
                    ],
                    package: '@types/node',
                  },
                ],
              },
            ],
            '@typescript-eslint/no-misused-promises': 'error',
            '@typescript-eslint/await-thenable': 'error',
            '@typescript-eslint/switch-exhaustiveness-check': 'error',
            'react-hooks/rules-of-hooks': 'error',
            'react-hooks/exhaustive-deps': 'warn',
            '@typescript-eslint/no-unsafe-assignment': 'warn',
            '@typescript-eslint/no-unsafe-argument': 'warn',
            '@typescript-eslint/no-unsafe-call': 'warn',
            '@typescript-eslint/no-unsafe-member-access': 'warn',
            '@typescript-eslint/no-unsafe-return': 'warn',
            '@typescript-eslint/no-unnecessary-type-assertion': 'warn',
            '@typescript-eslint/no-unnecessary-condition': 'warn',
            '@typescript-eslint/no-explicit-any': 'warn',
          },
    },
  ];
}
export default qualityConfig();
