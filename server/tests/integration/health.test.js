import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const queryRaw = vi.hoisted(() => vi.fn());
vi.mock('../../src/config/database.js', () => ({ prisma: { $queryRaw: queryRaw } }));

const { createApp } = await import('../../src/app.js');
const app = createApp();

beforeEach(() => {
  queryRaw.mockReset();
});

describe('health API', () => {
  it('reports that the server is running', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { status: 'ok' } });
  });

  it('reports a connected database', async () => {
    queryRaw.mockResolvedValue([{ '?column?': 1 }]);
    const res = await request(app).get('/api/health/db');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ database: 'connected' });
  });

  it('returns 503 without leaking details when the database is down', async () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    queryRaw.mockRejectedValue(new Error('secret-host refused connection'));
    const res = await request(app).get('/api/health/db');
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('DATABASE_UNAVAILABLE');
    expect(res.text).not.toContain('secret-host');
  });
});

describe('error handling', () => {
  it('returns a JSON 404 for unknown routes', async () => {
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('returns 400 for malformed JSON', async () => {
    const res = await request(app)
      .post('/api/health')
      .set('Origin', 'http://localhost:5173')
      .set('Content-Type', 'application/json')
      .send('{bad');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });
});
