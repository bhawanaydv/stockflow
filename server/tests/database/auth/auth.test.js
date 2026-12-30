import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { createTestApp, PASSWORD, setCookieHeader, tokenFrom } from '../support/testApp.js';

let api;
beforeAll(async () => {
  api = await createTestApp(inject('testDatabase'));
});
afterAll(() => api?.stop());
beforeEach(() => api.restart());

const login = (email, password = PASSWORD) => api.send('post', '/auth/login', { body: { email, password } });
const statusOfMe = async (token) => (await api.send('get', '/auth/me', { token })).status;

describe('register', () => {
  const body = { name: ' Asha ', email: ' Asha@Example.com ', password: 'long-enough' };

  it('creates a logged-in customer and never returns the password hash', async () => {
    const res = await api.send('post', '/auth/register', { body });
    expect(res.status).toBe(201);
    expect(res.body.data.user).toMatchObject({ name: 'Asha', email: 'asha@example.com', role: 'CUSTOMER' });
    expect(res.text).not.toMatch(/hash|long-enough/i);
    expect(await statusOfMe(tokenFrom(res))).toBe(200);

    const saved = await api.prisma.user.findUnique({ where: { email: 'asha@example.com' } });
    expect(saved.passwordHash).toMatch(/^\$2b\$/);
  });

  it('refuses an email that is already used, in any letter case', async () => {
    const res = await api.send('post', '/auth/register', { body: { ...body, email: 'ASHA@example.com' } });
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
  });

  it.each([
    ['a role', { role: 'ADMIN' }],
    ['a short password', { password: '1234567' }],
    ['a password over 72 bytes', { password: 'अ'.repeat(25) }],
    ['an invalid email', { email: 'nope' }],
    ['a blank name', { name: '  ' }],
  ])('refuses %s', async (_name, change) => {
    const res = await api.send('post', '/auth/register', { body: { ...body, email: 'new@example.com', ...change } });
    expect(res.status).toBe(400);
    expect(await api.prisma.user.count({ where: { email: 'new@example.com' } })).toBe(0);
  });
});

describe('login', () => {
  it('sets a strict HttpOnly cookie for 24 hours', async () => {
    const { email } = await api.createUser();
    const res = await login(email.toUpperCase());
    expect(res.status).toBe(200);
    expect(setCookieHeader(res)).toMatch(/^stockflow_token=[^;]+; Max-Age=86400; Path=\/; Expires=[^;]+; HttpOnly; SameSite=Strict$/);
    expect(res.text).not.toContain(tokenFrom(res));
  });

  it('gives the same answer for unknown email, wrong password and inactive account', async () => {
    const active = await api.createUser();
    const inactive = await api.createUser({ isActive: false });
    const answers = [await login('nobody@example.com'), await login(active.email, 'wrong'), await login(inactive.email)];
    for (const res of answers) {
      expect(res.status).toBe(401);
      expect(res.body).toEqual(answers[0].body);
      expect(setCookieHeader(res)).toBeUndefined();
    }
  });

  it('refuses a longer password that only starts with the right 72 bytes', async () => {
    const password = 'a'.repeat(72);
    const body = { name: 'Long', email: 'long@example.com', password };
    await api.send('post', '/auth/register', { body });
    expect((await login(body.email, password)).status).toBe(200);
    expect((await login(body.email, `${password}b`)).status).toBe(401);
  });
});

describe('login limits', () => {
  it('blocks after 5 failures, even with the right password, and says when to retry', async () => {
    const { email } = await api.createUser();
    for (let i = 0; i < 5; i += 1) expect((await login(email, 'wrong')).status).toBe(401);
    const res = await login(email);
    expect(res.status).toBe(429);
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('treats an unknown email the same way', async () => {
    for (let i = 0; i < 5; i += 1) await login('unknown@example.com', 'wrong');
    expect((await login('unknown@example.com', 'wrong')).status).toBe(429);
  });

  it('does not affect other accounts, or people who are already logged in', async () => {
    const victim = await api.createUser();
    const other = await api.createUser();
    const token = tokenFrom(await login(victim.email));
    for (let i = 0; i < 6; i += 1) await login(victim.email, 'wrong');
    expect(await statusOfMe(token)).toBe(200);
    expect((await login(other.email)).status).toBe(200);
  });

  it('does not count successful logins', async () => {
    const { email } = await api.createUser();
    for (let i = 0; i < 8; i += 1) expect((await login(email)).status).toBe(200);
  });

  it('allows 100 login and register requests per IP in 15 minutes', async () => {
    const send = (i) => api.send('post', i % 2 ? '/auth/login' : '/auth/register', { body: {} });
    for (let i = 0; i < 100; i += 1) expect((await send(i)).status).toBe(400);
    const res = await send(1);
    expect(res.body.error.code).toBe('TOO_MANY_REQUESTS');
    expect(res.headers['retry-after']).toBeDefined();
  });

  it('ignores a forged X-Forwarded-For header', async () => {
    const { email } = await api.createUser();
    const tryFrom = (ip) =>
      api.send('post', '/auth/login', { body: { email, password: 'wrong' } }).set('X-Forwarded-For', ip);
    vi.spyOn(console, 'error').mockImplementation(() => {}); // the limiter warns about this header
    for (let i = 0; i < 5; i += 1) await tryFrom(`203.0.113.${i}`);
    expect((await tryFrom('203.0.113.99')).status).toBe(429);
    vi.restoreAllMocks();
  });
});

describe('login while the database is down', () => {
  // The error Prisma really gives when it cannot connect.
  const connectionError = Object.assign(new Error("Can't reach database server"), {
    name: 'PrismaClientKnownRequestError', code: 'P1001',
  });
  afterEach(() => vi.restoreAllMocks());

  it('answers 503 and does not count the attempts as wrong passwords', async () => {
    const { email } = await api.createUser();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(api.prisma.user, 'findUnique').mockRejectedValue(connectionError);
    for (let i = 0; i < 12; i += 1) {
      const res = await login(email);
      expect(res.status).toBe(503);
      expect(setCookieHeader(res)).toBeUndefined();
    }
    vi.restoreAllMocks();

    // All 5 free attempts are still there, and real failures are still counted.
    for (let i = 0; i < 5; i += 1) expect((await login(email, 'wrong')).status).toBe(401);
    expect((await login(email)).status).toBe(429);
  });

  it('does not erase wrong passwords from before the outage', async () => {
    const { email } = await api.createUser();
    for (let i = 0; i < 4; i += 1) await login(email, 'wrong');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(api.prisma.user, 'findUnique').mockRejectedValue(connectionError);
    for (let i = 0; i < 3; i += 1) expect((await login(email)).status).toBe(503);
    vi.restoreAllMocks();
    expect((await login(email, 'wrong')).status).toBe(401);
    expect((await login(email)).status).toBe(429);
  });
});

describe('client address behind a proxy', () => {
  beforeEach(() => api.restart({ proxyHops: 1 }));
  const wrongLogin = async (email, ip) =>
    (await api.send('post', '/auth/login', { ip, body: { email, password: 'wrong' } })).status;

  it('treats one IPv6 network as one source, and another network separately', async () => {
    const { email } = await api.createUser();
    for (let i = 1; i <= 5; i += 1) expect(await wrongLogin(email, `2001:db8:1:${i}::${i}`)).toBe(401);
    expect(await wrongLogin(email, '2001:db8:1:99::1')).toBe(429);
    expect(await wrongLogin(email, '2001:db8:2:1::1')).toBe(401);
  });

  it('uses the address added by the proxy, not one the client put in front of it', async () => {
    const { email } = await api.createUser();
    for (let i = 1; i <= 5; i += 1) await wrongLogin(email, `198.51.100.${i}, 203.0.113.7`);
    expect(await wrongLogin(email, '198.51.100.99, 203.0.113.7')).toBe(429);
    expect(await wrongLogin(email, '203.0.113.8')).toBe(401);
  });
});

describe('logout', () => {
  it('only clears this browser: a copied token keeps working', async () => {
    const { email } = await api.createUser();
    const copiedToken = tokenFrom(await login(email));
    const res = await api.send('post', '/auth/logout', { token: copiedToken });
    expect(setCookieHeader(res)).toMatch(/^stockflow_token=; Path=\/; Expires=Thu, 01 Jan 1970[^;]*; HttpOnly; SameSite=Strict$/);
    // Known and documented limit of V1. Use logout-all to revoke tokens.
    expect(await statusOfMe(copiedToken)).toBe(200);
  });

  it('logout-all revokes every token of this user, and of nobody else', async () => {
    const { email } = await api.createUser();
    const other = await api.createUser();
    const phone = tokenFrom(await login(email));
    const laptop = tokenFrom(await login(email));
    const otherToken = tokenFrom(await login(other.email));

    const res = await api.send('post', '/auth/logout-all', { token: laptop });
    expect(tokenFrom(res)).toBe('');
    expect(await statusOfMe(phone)).toBe(401);
    expect(await statusOfMe(laptop)).toBe(401);
    expect(await statusOfMe(otherToken)).toBe(200);
    expect((await login(email)).status).toBe(200);
  });
});

describe('every request checks the database', () => {
  it('refuses a deleted user, an inactive user and an old token version', async () => {
    const user = await api.createUser();
    const token = api.signToken(user);
    const update = (data) => api.prisma.user.update({ where: { id: user.id }, data });
    expect(await statusOfMe(token)).toBe(200);
    await update({ isActive: false });
    expect(await statusOfMe(token)).toBe(401);
    await update({ isActive: true, tokenVersion: 1 });
    expect(await statusOfMe(token)).toBe(401);
    await update({ tokenVersion: 0 });
    expect(await statusOfMe(token)).toBe(200);
    await api.prisma.user.delete({ where: { id: user.id } });
    expect(await statusOfMe(token)).toBe(401);
  });

  it('answers 503, not 401, when the database cannot be reached', async () => {
    const token = api.signToken(await api.createUser());
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(api.prisma.user, 'findUnique').mockRejectedValueOnce(new Error('connection lost'));
    expect(await statusOfMe(token)).toBe(503);
    vi.restoreAllMocks();
  });
});
