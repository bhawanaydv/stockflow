import { gzipSync } from 'node:zlib';
import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/database.js';
import { errorHandler } from '../../src/middleware/error.middleware.js';

// The database address in vitest.config.js does not work, so every query really fails.
const app = createApp();
const post = (path, headers = {}) =>
  request(app).post(path).set({ Origin: 'http://localhost:5173', 'Content-Type': 'application/json', ...headers });

let logged;
beforeEach(() => {
  logged = '';
  vi.spyOn(console, 'error').mockImplementation((...args) => {
    logged += `${args.map((arg) => arg?.stack ?? arg).join(' ')}\n`;
  });
});
afterEach(() => vi.restoreAllMocks());

describe('requests that cannot be read', () => {
  const login = '/api/auth/login';
  it.each([
    ['malformed JSON', () => post(login).send('{"password": "my-secret'), 400, 'INVALID_JSON'],
    ['malformed URL', () => request(app).patch('/api/users/%E0').set('Origin', 'http://localhost:5173'), 400, 'BAD_REQUEST'],
    ['damaged gzip body', () => post(login, { 'Content-Encoding': 'gzip' }).send('my-secret'), 400, 'BAD_REQUEST'],
    ['body over 100 KB', () => post(login).send(JSON.stringify({ password: 'my-secret'.repeat(20_000) })), 413, 'BODY_TOO_LARGE'],
    ['unknown charset', () => post(login, { 'Content-Type': 'application/json; charset=foo' }).send('{}'), 415, 'UNSUPPORTED_MEDIA_TYPE'],
    ['unknown encoding', () => post(login, { 'Content-Encoding': 'foo' }).send('{}'), 415, 'UNSUPPORTED_MEDIA_TYPE'],
  ])('%s', async (_name, send, status, code) => {
    const res = await send();
    expect(res.status).toBe(status);
    expect(res.body).toMatchObject({ success: false, error: { code } });
    expect(res.text + logged).not.toContain('my-secret');
    expect(logged).toBe(''); // the client's mistake, not ours
  });

  it('limits the size after decompression', async () => {
    const bomb = gzipSync(JSON.stringify({ password: 'x'.repeat(5_000_000) }));
    const req = post(login, { 'Content-Encoding': 'gzip' });
    req.write(bomb);
    expect((await req).status).toBe(413);
  });

  it('still checks the Origin first', async () => {
    const res = await post(login, { Origin: 'https://evil.example' }).send('{broken');
    expect(res.status).toBe(403);
  });
});

describe('database down', () => {
  it.each([
    ['/api/auth/login', { email: 'a@example.com', password: 'my-secret' }],
    ['/api/auth/register', { name: 'A', email: 'a@example.com', password: 'my-secret' }],
  ])('%s answers 503 every time, never 429', async (path, body) => {
    for (let i = 0; i < 7; i += 1) {
      const res = await post(path).send(body);
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
      expect(res.headers['set-cookie']).toBeUndefined();
    }
    expect(logged).toMatch(/Request failed: .*(P1001|ECONNREFUSED)/);
    expect(logged).not.toMatch(/my-secret|a@example\.com|\$2b\$/);
  });
});

describe('unexpected errors', () => {
  const data = { name: 'A', email: 'a@example.com', passwordHash: 'HASH-VALUE', wrongField: 1 };

  function appThatFails(startResponse) {
    const failing = express();
    failing.set('env', 'development'); // Express's own handler logs nothing in test mode
    failing.get('/', async (req, res) => {
      if (startResponse) res.write('x');
      await prisma.user.create({ data });
    });
    failing.use(errorHandler);
    return failing;
  }

  it('log where a Prisma error happened, but not the data in its message', async () => {
    // Proves that the risk is real: Prisma's own message does contain the hash.
    await expect(prisma.user.create({ data })).rejects.toThrow('HASH-VALUE');

    const res = await request(appThatFails(false)).get('/');
    expect(res.status).toBe(500);
    expect(logged).toContain('PrismaClientValidationError');
    expect(logged).toContain('errors.test.js');
    expect(res.text + logged).not.toMatch(/HASH-VALUE|a@example\.com/);
  });

  it('are logged safely when the response has already started', async () => {
    await expect(request(appThatFails(true)).get('/')).rejects.toThrow();
    expect(logged).toContain('PrismaClientValidationError');
    expect(logged).not.toMatch(/HASH-VALUE|a@example\.com/);
  });
});
