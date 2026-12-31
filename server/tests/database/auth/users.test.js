import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { createTestApp, PASSWORD, tokenFrom } from '../support/testApp.js';

const NEW_PASSWORD = 'brand-new-password';
let api;
let warehouse;

beforeAll(async () => {
  api = await createTestApp(inject('testDatabase'));
  warehouse = await api.createWarehouse('DEL');
});
afterAll(() => api?.stop());
beforeEach(async () => {
  api.restart();
  await api.prisma.auditLog.deleteMany();
  await api.prisma.user.deleteMany();
});

const as = (user) => ({ token: api.signToken(user) });
const createAdmin = () => api.createUser({ role: 'ADMIN' });
const createStaffUser = (values) => api.createUser({ role: 'WAREHOUSE_STAFF', warehouseId: warehouse.id, ...values });
const statusOfMe = async (token) => (await api.send('get', '/auth/me', { token })).status;
const auditLogs = () => api.prisma.auditLog.findMany({ orderBy: { id: 'asc' } });
const login = (email, password) => api.send('post', '/auth/login', { body: { email, password } });

describe('permissions', () => {
  const adminEndpoints = [
    ['get', '/users'],
    ['post', '/users'],
    ['patch', '/users/1'],
    ['post', '/users/1/reset-password'],
  ];
  const everyoneEndpoints = [
    ['get', '/auth/me', 200],
    ['patch', '/users/me', 400], // 400 = allowed in, but the empty body is not valid
    ['patch', '/users/me/password', 400],
    ['post', '/auth/logout-all', 200],
  ];

  it.each([...adminEndpoints, ...everyoneEndpoints])('%s %s needs a login', async (method, path) => {
    expect((await api.send(method, path)).status).toBe(401);
  });

  it.each(['INVENTORY_MANAGER', 'WAREHOUSE_STAFF', 'CUSTOMER'])('%s cannot manage users', async (role) => {
    const user = await api.createUser({ role, warehouseId: role === 'WAREHOUSE_STAFF' ? warehouse.id : null });
    for (const [method, path] of adminEndpoints) {
      expect((await api.send(method, path, as(user))).status, `${method} ${path}`).toBe(403);
    }
  });

  it.each(['ADMIN', 'INVENTORY_MANAGER', 'WAREHOUSE_STAFF', 'CUSTOMER'])('%s can use their own account', async (role) => {
    const user = await api.createUser({ role, warehouseId: role === 'WAREHOUSE_STAFF' ? warehouse.id : null });
    for (const [method, path, status] of everyoneEndpoints) {
      expect((await api.send(method, path, as(user))).status, `${method} ${path}`).toBe(status);
    }
  });

  it('applies a role change to the very next request', async () => {
    const [, admin] = [await createAdmin(), await createAdmin()];
    const token = api.signToken(admin);
    expect((await api.send('get', '/users', { token })).status).toBe(200);
    await api.prisma.user.update({ where: { id: admin.id }, data: { role: 'INVENTORY_MANAGER' } });
    expect((await api.send('get', '/users', { token })).status).toBe(403);
  });
});

describe('own account', () => {
  it('updates name and phone, but nothing else', async () => {
    const user = await api.createUser();
    const res = await api.send('patch', '/users/me', { ...as(user), body: { name: 'New', phone: '+919876543210' } });
    expect(res.body.data.user).toMatchObject({ name: 'New', phone: '+919876543210' });
    for (const body of [{ role: 'ADMIN' }, { email: 'x@example.com' }, { isActive: true }]) {
      expect((await api.send('patch', '/users/me', { ...as(user), body })).status).toBe(400);
    }
  });

  it('changing the password revokes copied tokens but keeps this browser logged in', async () => {
    const user = await api.createUser();
    const copiedToken = api.signToken(user);
    const body = { currentPassword: PASSWORD, newPassword: NEW_PASSWORD };
    const res = await api.send('patch', '/users/me/password', { ...as(user), body });
    expect(res.status).toBe(200);
    expect(await statusOfMe(copiedToken)).toBe(401);
    expect(await statusOfMe(tokenFrom(res))).toBe(200);
    expect((await login(user.email, PASSWORD)).status).toBe(401);
    expect((await login(user.email, NEW_PASSWORD)).status).toBe(200);
  });

  it('needs the current password, a different new one, and limits guessing', async () => {
    const user = await api.createUser();
    const change = (currentPassword, newPassword = NEW_PASSWORD) =>
      api.send('patch', '/users/me/password', { ...as(user), body: { currentPassword, newPassword } });
    expect((await change(PASSWORD, PASSWORD)).body.error.code).toBe('SAME_PASSWORD');
    for (let i = 0; i < 4; i += 1) expect((await change('wrong')).body.error.code).toBe('WRONG_PASSWORD');
    expect((await change(PASSWORD)).status).toBe(429);
    expect(await statusOfMe(api.signToken(user))).toBe(200);
  });
});

describe('own password: throttling details', () => {
  const change = (user, currentPassword, ip) =>
    api.send('patch', '/users/me/password', { ...as(user), ip, body: { currentPassword, newPassword: NEW_PASSWORD } });

  it('cannot be avoided by changing the address inside one IPv6 network', async () => {
    api.restart({ proxyHops: 1 });
    const user = await api.createUser();
    for (let i = 1; i <= 5; i += 1) expect((await change(user, 'wrong', `2001:db8:1:${i}::1`)).status).toBe(400);
    expect((await change(user, PASSWORD, '2001:db8:1:99::1')).status).toBe(429);
  });

  it('does not count attempts that failed because of the database', async () => {
    const user = await api.createUser();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(api.prisma.user, 'findUniqueOrThrow')
      .mockRejectedValue(new Error('Connection terminated due to connection timeout'));
    for (let i = 0; i < 8; i += 1) expect((await change(user, PASSWORD)).status).toBe(503);
    vi.restoreAllMocks();
    expect((await change(user, PASSWORD)).status).toBe(200);
  });
});

describe('admin: list users', () => {
  it('filters, searches and paginates without password hashes', async () => {
    const admin = await createAdmin();
    await api.createUser({ name: 'Ravi Kumar' });
    await api.createUser({ name: 'Ravi Shah', isActive: false });
    const list = async (query) => (await api.send('get', `/users?${query}`, as(admin))).body.data;
    expect((await list('search=RAVI')).total).toBe(2);
    expect((await list('search=ravi&isActive=false')).users.map((u) => u.name)).toEqual(['Ravi Shah']);
    expect((await list('role=ADMIN')).total).toBe(1);
    expect((await list('search=%25')).total).toBe(0); // % is text, not "anything"
    expect((await list('search=_')).total).toBe(0);
    const page = await list('page=2&pageSize=2');
    expect(page).toMatchObject({ page: 2, pageSize: 2, total: 3 });
    expect(page.users).toHaveLength(1);
    expect(JSON.stringify(page)).not.toMatch(/hash|tokenVersion/i);
    expect((await api.send('get', '/users?pageSize=1000', as(admin))).status).toBe(400);
  });
});

describe('admin: create staff', () => {
  const staff = { name: 'Staff', email: 'staff@example.com', password: PASSWORD, role: 'WAREHOUSE_STAFF' };

  it('creates staff who must choose their own password, and records who did it', async () => {
    const admin = await createAdmin();
    const res = await api.send('post', '/users', { ...as(admin), body: { ...staff, warehouseId: warehouse.id } });
    expect(res.status).toBe(201);
    expect(res.body.data.user).toMatchObject({ warehouseId: warehouse.id, mustChangePassword: true });
    const [log] = await auditLogs();
    expect(log).toMatchObject({ userId: admin.id, action: 'USER_CREATED', entityId: res.body.data.user.id });
    expect(res.text + JSON.stringify(log)).not.toMatch(new RegExp(`${PASSWORD}|\\$2b\\$`));
  });

  it('refuses wrong warehouses, customers and duplicate emails, and saves nothing', async () => {
    const admin = await createAdmin();
    const closed = await api.createWarehouse('OLD', { isActive: false });
    const attempts = [
      [{}, 400],
      [{ warehouseId: 9999 }, 400],
      [{ warehouseId: closed.id }, 400],
      [{ role: 'INVENTORY_MANAGER', warehouseId: warehouse.id }, 400],
      [{ role: 'CUSTOMER' }, 400],
      [{ warehouseId: warehouse.id, email: admin.email }, 409],
    ];
    for (const [change, status] of attempts) {
      const res = await api.send('post', '/users', { ...as(admin), body: { ...staff, ...change } });
      expect(res.status, JSON.stringify(change)).toBe(status);
    }
    expect(await api.prisma.user.count()).toBe(1);
    expect(await auditLogs()).toEqual([]);
  });
});

describe('admin: change access', () => {
  const update = (admin, user, body) => api.send('patch', `/users/${user.id}`, { ...as(admin), body });

  it('changes a role, clears the old warehouse and records both states', async () => {
    const admin = await createAdmin();
    const user = await createStaffUser();
    const res = await update(admin, user, { role: 'INVENTORY_MANAGER' });
    expect(res.body.data.user).toMatchObject({ role: 'INVENTORY_MANAGER', warehouseId: null });
    expect((await auditLogs())[0]).toMatchObject({
      userId: admin.id,
      action: 'USER_ACCESS_CHANGED',
      oldData: { role: 'WAREHOUSE_STAFF', warehouseId: warehouse.id, isActive: true },
      newData: { role: 'INVENTORY_MANAGER', warehouseId: null, isActive: true },
    });
    expect((await update(admin, user, { role: 'WAREHOUSE_STAFF' })).body.error.code).toBe('INVALID_WAREHOUSE');
  });

  it('deactivation revokes tokens for good, even if the account is activated again', async () => {
    const admin = await createAdmin();
    const user = await createStaffUser();
    const oldToken = api.signToken(user);
    await update(admin, user, { isActive: false });
    expect(await statusOfMe(oldToken)).toBe(401);
    expect((await login(user.email, PASSWORD)).status).toBe(401);
    await update(admin, user, { isActive: true });
    expect(await statusOfMe(oldToken)).toBe(401);
    expect((await login(user.email, PASSWORD)).status).toBe(200);
  });

  it('activates staff again only if their warehouse is still open', async () => {
    const admin = await createAdmin();
    const closed = await api.createWarehouse('SHUT', { isActive: false });
    const user = await createStaffUser({ warehouseId: closed.id, isActive: false });
    const refused = await update(admin, user, { isActive: true });
    expect([refused.status, refused.body.error.code]).toEqual([400, 'INVALID_WAREHOUSE']);
    expect((await api.prisma.user.findUnique({ where: { id: user.id } })).isActive).toBe(false);
    expect(await auditLogs()).toEqual([]);
    const moved = await update(admin, user, { isActive: true, warehouseId: warehouse.id });
    expect(moved.body.data.user).toMatchObject({ isActive: true, warehouseId: warehouse.id });
  });

  it('activates managers and customers again without a warehouse', async () => {
    const admin = await createAdmin();
    for (const role of ['INVENTORY_MANAGER', 'CUSTOMER']) {
      const user = await api.createUser({ role, isActive: false });
      expect((await update(admin, user, { isActive: true })).body.data.user).toMatchObject({ role, isActive: true, warehouseId: null });
    }
  });

  it('can deactivate a customer but not turn one into staff', async () => {
    const admin = await createAdmin();
    const customer = await api.createUser();
    expect((await update(admin, customer, { role: 'ADMIN' })).body.error.code).toBe('CUSTOMER_ACCOUNT');
    expect((await update(admin, customer, { isActive: false })).status).toBe(200);
  });

  it('writes no audit entry when nothing changes, and answers 404 for unknown users', async () => {
    const admin = await createAdmin();
    expect((await update(admin, admin, { role: 'ADMIN' })).status).toBe(200);
    expect(await auditLogs()).toEqual([]);
    expect((await update(admin, { id: 999999 }, { isActive: false })).status).toBe(404);
  });

  it('keeps at least one active admin', async () => {
    const admin = await createAdmin();
    await api.createUser({ role: 'ADMIN', isActive: false });
    for (const body of [{ isActive: false }, { role: 'INVENTORY_MANAGER' }]) {
      expect((await update(admin, admin, body)).body.error.code).toBe('LAST_ADMIN');
    }
  });

  it('keeps one admin even when two admins remove each other at the same moment', async () => {
    const [a, b] = [await createAdmin(), await createAdmin()];
    const results = await api.runBehindLock('SELECT id FROM users ORDER BY id FOR UPDATE', [
      () => update(a, b, { isActive: false }),
      () => update(b, a, { isActive: false }),
    ]);
    // A clear refusal for the second one, not a database deadlock (500).
    expect(results.map((result) => result.value.status).sort()).toEqual([200, 409]);
    expect(await api.prisma.user.count({ where: { role: 'ADMIN', isActive: true } })).toBe(1);
  });
});

describe('admin: reset a staff password', () => {
  const reset = (admin, user, password = NEW_PASSWORD) =>
    api.send('post', `/users/${user.id}/reset-password`, { ...as(admin), body: { password } });

  it('revokes old tokens and forces a new password at the next login', async () => {
    const admin = await createAdmin();
    const user = await createStaffUser();
    const oldToken = api.signToken(user);

    const res = await reset(admin, user);
    expect(res.body).toEqual({ success: true, data: null });
    expect(await statusOfMe(oldToken)).toBe(401);
    expect((await login(user.email, PASSWORD)).status).toBe(401);

    const token = tokenFrom(await login(user.email, NEW_PASSWORD));
    expect((await api.send('get', '/auth/me', { token })).body.data.user.mustChangePassword).toBe(true);
    const blocked = await api.send('patch', '/users/me', { token, body: { name: 'X' } });
    expect(blocked.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');

    const change = (newPassword) =>
      api.send('patch', '/users/me/password', { token, body: { currentPassword: NEW_PASSWORD, newPassword } });
    expect((await change(NEW_PASSWORD)).body.error.code).toBe('SAME_PASSWORD');
    const newToken = tokenFrom(await change('my-own-password'));
    expect((await api.send('patch', '/users/me', { token: newToken, body: { name: 'X' } })).status).toBe(200);
  });

  it('blocks admin work too until an admin has replaced a reset password', async () => {
    const admin = await createAdmin();
    const second = await createAdmin();
    await reset(admin, second);
    const token = tokenFrom(await login(second.email, NEW_PASSWORD));
    expect((await api.send('get', '/users', { token })).body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
  });

  it.each(['reset', 'change'])('wins over a password change at the same moment (first: %s)', async (first) => {
    const admin = await createAdmin();
    const user = await createStaffUser();
    const body = { currentPassword: PASSWORD, newPassword: 'chosen-by-the-user' };
    const actions = {
      reset: () => reset(admin, user),
      change: () => api.send('patch', '/users/me/password', { ...as(user), body }),
    };
    const order = first === 'reset' ? ['reset', 'change'] : ['change', 'reset'];
    // The change has already checked the old password when it gets stuck behind the lock.
    const results = await api.runBehindLock(
      `SELECT id FROM users WHERE id = ${user.id} FOR UPDATE`,
      order.map((name) => actions[name]),
    );
    const responses = Object.fromEntries(order.map((name, i) => [name, results[i].value]));

    expect(responses.reset.status).toBe(200);
    expect(responses.change.status).toBe(first === 'reset' ? 401 : 200);
    // Whatever the order, only the admin's password works, and it has to be replaced.
    expect((await login(user.email, body.newPassword)).status).toBe(401);
    expect((await login(user.email, NEW_PASSWORD)).body.data.user.mustChangePassword).toBe(true);
    expect(await statusOfMe(api.signToken(user))).toBe(401);
    if (first === 'change') expect(await statusOfMe(tokenFrom(responses.change))).toBe(401);
  });

  it('does not deadlock with an access change of the same user', async () => {
    const admin = await createAdmin();
    const user = await createStaffUser();
    // The reset stops just before its audit entry; the access change then waits for the reset.
    const results = await api.runBehindLock('LOCK TABLE audit_logs IN SHARE MODE', [
      () => reset(admin, user),
      () => api.send('patch', `/users/${user.id}`, { ...as(admin), body: { isActive: false } }),
    ]);
    expect(results.map((result) => result.value.status)).toEqual([200, 200]);
    expect((await auditLogs()).map((log) => log.action)).toEqual(['USER_PASSWORD_RESET', 'USER_ACCESS_CHANGED']);
  });

  it('is recorded without the password', async () => {
    const admin = await createAdmin();
    const user = await createStaffUser();
    await reset(admin, user);
    const logs = await auditLogs();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ userId: admin.id, action: 'USER_PASSWORD_RESET', entityId: user.id, oldData: null, newData: null });
  });

  it('refuses customers, your own account, unknown users and weak passwords', async () => {
    const admin = await createAdmin();
    const customer = await api.createUser();
    expect((await reset(admin, customer)).body.error.code).toBe('CUSTOMER_ACCOUNT');
    expect((await reset(admin, admin)).body.error.code).toBe('OWN_ACCOUNT');
    expect((await reset(admin, { id: 999999 })).status).toBe(404);
    expect((await reset(admin, customer, 'short')).status).toBe(400);
    expect(await auditLogs()).toEqual([]);
  });
});
