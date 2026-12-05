import { defineConfig } from 'vitest/config';

// npm run test:pg: the same suite on PostgreSQL (DATABASE_URL). Files run one at a time,
// because each createTestApp() drops and rebuilds the public schema of that database.
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: ['tests/a11y/**', 'node_modules/**'],
    env: { PMGT_FAULTS: '1', PMGT_TEST_DB: 'pg' },
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
