import { afterAll, beforeAll, expect, inject, it } from 'vitest';
import { createTestApp } from '../support/testApp.js';

let api;
let isDatabaseUnavailable;
beforeAll(async () => {
  api = await createTestApp(inject('testDatabase'));
  ({ isDatabaseUnavailable } = await import('../../../src/utils/safeError.js'));
});
afterAll(() => api?.stop());

const errorOf = (promise) => promise.then(() => null, (err) => err);

it('recognises a connection that PostgreSQL closes, and works again afterwards', async () => {
  const single = await errorOf(api.prisma.$queryRaw`SELECT 1 FROM pg_terminate_backend(pg_backend_pid())`);
  expect(isDatabaseUnavailable(single)).toBe(true);

  const inTransaction = await errorOf(api.prisma.$transaction(async (tx) => {
    const [{ pid }] = await tx.$queryRaw`SELECT pg_backend_pid() AS pid`;
    await api.prisma.$queryRaw`SELECT pg_terminate_backend(${pid}::int)::text`;
    await tx.user.count();
  }));
  expect(isDatabaseUnavailable(inTransaction)).toBe(true);

  expect(await api.prisma.user.count()).toBe(0);
});

it('does not treat a rejected query as an outage', async () => {
  const err = await errorOf(api.prisma.$queryRaw`SELECT ${'not-a-number'}::int`);
  expect(err.message).toContain('not-a-number');
  expect(isDatabaseUnavailable(err)).toBe(false);
});
