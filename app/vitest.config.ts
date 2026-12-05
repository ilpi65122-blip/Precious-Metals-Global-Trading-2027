import { defineConfig } from 'vitest/config';

// npm test: PGlite in memory, one fresh database per createTestApp().
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: ['tests/a11y/**', 'node_modules/**'],
    env: { PMGT_FAULTS: '1', PMGT_TEST_DB: 'pglite' },
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
