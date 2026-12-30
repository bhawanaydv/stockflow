import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/{unit,integration}/**/*.test.js'],
    // Fake values, so tests can never touch the real Neon database.
    env: {
      NODE_ENV: 'test',
      CLIENT_URL: 'http://localhost:5173',
      DATABASE_URL: 'postgresql://test:test@localhost:1/test',
      JWT_SECRET: 'test-secret-that-is-only-used-in-tests',
    },
  },
});
