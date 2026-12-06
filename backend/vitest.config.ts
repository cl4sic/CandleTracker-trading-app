import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@candletracker/shared': path.resolve(__dirname, '../shared/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    exclude:
      process.env.RUN_LIVE_TESTS === '1'
        ? ['node_modules/**']
        : ['test/**/*.live.integration.test.ts', 'node_modules/**'],
  },
});
