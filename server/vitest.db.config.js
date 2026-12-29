import { defineConfig } from 'vitest/config';

// Database tests: need a local PostgreSQL server. See tests/README.md.
export default defineConfig({
  test: {
    include: ['tests/database/**/*.test.js'],
    globalSetup: 'tests/database/support/globalSetup.js',
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
