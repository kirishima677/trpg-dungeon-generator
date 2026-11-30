import config from './markdownlint.mjs';
import { fileURLToPath } from 'node:url';
export default {
  ...config,
  noBanner: true,
  noProgress: true,
  outputFormatters: [
    [
      fileURLToPath(
        new URL(
          '../../../scripts/quality/markdown-formatter.mjs',
          import.meta.url,
        ),
      ),
    ],
  ],
};
