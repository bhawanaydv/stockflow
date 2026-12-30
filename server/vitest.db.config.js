import { defineConfig } from 'vitest/config';

// Database tests: need a local PostgreSQL server. See tests/README.md.
export default defineConfig({
  test: {
    include: ['tests/database/**/*.test.js'],
    globalSetup: 'tests/database/support/globalSetup.js',
    // Unusable database URLs: tests set the real temporary one themselves. Without these,
    // code that loads server/.env could pick up the Neon URL.
    env: {
      NODE_ENV: 'test',
      CLIENT_URL: 'http://localhost:5173',
      DATABASE_URL: 'postgresql://blocked:blocked@localhost:1/blocked',
      DIRECT_URL: 'postgresql://blocked:blocked@localhost:1/blocked',
      JWT_SECRET: 'test-secret-that-is-only-used-in-tests',
    },
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
