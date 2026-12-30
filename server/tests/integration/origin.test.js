import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config/database.js', () => ({ prisma: {} }));
const { createApp } = await import('../../src/app.js');
const app = createApp();
const ALLOWED = 'http://localhost:5173';

function send(method, origin) {
  const req = request(app)[method]('/api/auth/logout');
  return origin === undefined ? req : req.set('Origin', origin);
}

describe('Origin check', () => {
  it('accepts the frontend origin', async () => {
    expect((await send('post', ALLOWED)).status).toBe(200);
  });

  it.each([
    ['missing', undefined],
    ['null', 'null'],
    ['another website', 'https://evil.example'],
    ['another port', 'http://localhost:5174'],
    ['https instead of http', 'https://localhost:5173'],
    ['127.0.0.1 instead of localhost', 'http://127.0.0.1:5173'],
    ['the allowed origin as a prefix', `${ALLOWED}.evil.example`],
    ['a trailing slash', `${ALLOWED}/`],
    ['two origins', `${ALLOWED}, https://evil.example`],
  ])('refuses: %s', async (_name, origin) => {
    const res = await send('post', origin);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('UNTRUSTED_ORIGIN');
  });

  it.each(['post', 'put', 'patch', 'delete'])('covers %s requests, before anything else', async (method) => {
    expect((await send(method, 'https://evil.example')).body.error.code).toBe('UNTRUSTED_ORIGIN');
  });

  it('does not need an Origin for GET', async () => {
    expect((await request(app).get('/api/health')).status).toBe(200);
  });
});

it('sends no CORS headers and forbids caching', async () => {
  const res = await request(app).get('/api/health').set('Origin', 'https://evil.example');
  expect(Object.keys(res.headers).filter((name) => name.startsWith('access-control-'))).toEqual([]);
  expect(res.headers['cache-control']).toBe('no-store');
});
