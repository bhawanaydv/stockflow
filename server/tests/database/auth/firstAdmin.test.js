import { afterAll, beforeAll, beforeEach, expect, inject, it } from 'vitest';
import { createTestApp } from '../support/testApp.js';

const input = { name: 'Admin', email: 'admin@example.com', password: 'admin-password' };
let api;
let createFirstAdmin;

beforeAll(async () => {
  api = await createTestApp(inject('testDatabase'));
  ({ createFirstAdmin } = await import('../../../src/modules/users/users.service.js'));
});
afterAll(() => api?.stop());
beforeEach(async () => {
  await api.prisma.auditLog.deleteMany();
  await api.prisma.user.deleteMany();
});

it('creates an admin who can log in, with an audit entry that has no password', async () => {
  const admin = await createFirstAdmin(input);
  const { name, ...credentials } = input;
  const res = await api.send('post', '/auth/login', { body: credentials });
  expect(res.body.data.user).toMatchObject({ id: admin.id, role: 'ADMIN', mustChangePassword: false });
  const logs = await api.prisma.auditLog.findMany();
  expect(logs).toHaveLength(1);
  expect(logs[0]).toMatchObject({ userId: null, action: 'FIRST_ADMIN_CREATED', entityId: admin.id });
  expect(JSON.stringify([admin, logs])).not.toMatch(/admin-password|\$2b\$/);
});

it.each([true, false])('changes nothing if an admin exists (active: %s)', async (isActive) => {
  await api.createUser({ role: 'ADMIN', isActive });
  await expect(createFirstAdmin(input)).rejects.toMatchObject({ code: 'ADMIN_EXISTS' });
  expect(await api.prisma.user.count()).toBe(1);
});

it('does not promote or change an existing customer', async () => {
  const customer = await api.createUser({ email: input.email });
  await expect(createFirstAdmin(input)).rejects.toMatchObject({ code: 'EMAIL_TAKEN' });
  expect(await api.prisma.user.findMany()).toEqual([customer]);
});

it('creates only one admin when run several times at once', async () => {
  const attempts = [1, 2, 3].map((n) => () => createFirstAdmin({ ...input, email: `admin${n}@example.com` }));
  const lock = "SELECT pg_advisory_xact_lock(hashtext('stockflow-first-admin'))";
  const results = await api.runBehindLock(lock, attempts);
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  expect(await api.prisma.user.count({ where: { role: 'ADMIN' } })).toBe(1);
});
