// Fingerprint policy v2: include heading hierarchy and neighboring content, not global per-file counts.
export default {
  config: {
    default: true,
    MD013: false,
    MD024: { siblings_only: true },
    MD033: false,
    MD041: false,
    MD060: false,
  },
  ignores: [
    'node_modules',
    'dist',
    'test-results',
    'playwright-report',
    'tools/quality/fixtures',
    '.git',
  ],
};
