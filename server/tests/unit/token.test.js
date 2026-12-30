import jwt from 'jsonwebtoken';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { signToken, verifyToken } from '../../src/utils/token.js';

const secret = process.env.JWT_SECRET;
const user = { id: 7, tokenVersion: 3 };

// A correct token, except for the given changes.
function makeToken({ claims = {}, options = {}, key = secret } = {}) {
  return jwt.sign({ ver: 3, ...claims }, key, {
    algorithm: 'HS256', subject: '7', issuer: 'stockflow-api', audience: 'stockflow-web', expiresIn: '1h', ...options,
  });
}

afterEach(() => vi.useRealTimers());

describe('tokens', () => {
  it('returns the user id and version of a valid token', () => {
    expect(verifyToken(signToken(user))).toEqual({ userId: 7, tokenVersion: 3 });
    expect(verifyToken(makeToken())).toEqual({ userId: 7, tokenVersion: 3 });
  });

  it('contains no personal data or role', () => {
    const payload = jwt.decode(signToken({ ...user, email: 'a@example.com', role: 'ADMIN', passwordHash: 'x' }));
    expect(Object.keys(payload).sort()).toEqual(['aud', 'exp', 'iat', 'iss', 'sub', 'ver']);
    expect(payload.exp - payload.iat).toBe(24 * 60 * 60);
  });

  it('expires after 24 hours', () => {
    vi.useFakeTimers();
    const token = signToken(user);
    vi.advanceTimersByTime(24 * 60 * 60 * 1000 - 2000);
    expect(verifyToken(token)).not.toBeNull();
    vi.advanceTimersByTime(3000);
    expect(verifyToken(token)).toBeNull();
  });

  it('rejects a token whose payload was edited', () => {
    const [header, , signature] = signToken(user).split('.');
    const payload = Buffer.from(JSON.stringify({ ...jwt.decode(signToken(user)), sub: '1' })).toString('base64url');
    expect(verifyToken(`${header}.${payload}.${signature}`)).toBeNull();
  });

  it.each([
    ['another secret', () => makeToken({ key: 'another-secret-that-is-long-enough-123' })],
    ['no signature (alg: none)', () => makeToken({ key: '', options: { algorithm: 'none' } })],
    ['another algorithm', () => makeToken({ options: { algorithm: 'HS512' } })],
    ['wrong issuer', () => makeToken({ options: { issuer: 'someone-else' } })],
    ['wrong audience', () => makeToken({ options: { audience: 'another-app' } })],
    ['subject that is not an id', () => makeToken({ options: { subject: '7 OR 1=1' } })],
    ['subject too large for the database', () => makeToken({ options: { subject: '9999999999' } })],
    ['missing version', () => makeToken({ claims: { ver: undefined } })],
    ['missing expiry', () => jwt.sign({ ver: 3, sub: '7', iss: 'stockflow-api', aud: 'stockflow-web' }, secret)],
    ['longer lifetime than allowed', () => makeToken({ claims: { iat: Math.floor(Date.now() / 1000) - 90_000 }, options: { expiresIn: '30d' } })],
    ['garbage', () => 'not-a-token'],
    ['nothing', () => undefined],
  ])('rejects: %s', (_name, create) => {
    expect(verifyToken(create())).toBeNull();
  });
});
