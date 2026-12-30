import { describe, expect, it } from 'vitest';
import { envSchema } from '../../src/config/envSchema.js';
import { authCookieSettings } from '../../src/utils/authCookie.js';

const production = {
  NODE_ENV: 'production',
  CLIENT_URL: 'https://stockflow.example/',
  DATABASE_URL: 'postgresql://u:p@db.example/stockflow',
  JWT_SECRET: 'x'.repeat(32),
  TRUST_PROXY_HOPS: '2',
};
const problemsWith = (changes) =>
  envSchema.safeParse({ ...production, ...changes }).error?.issues.map((issue) => issue.path[0]);

describe('auth cookie', () => {
  it('uses strict settings in production', () => {
    expect(authCookieSettings('production')).toEqual({
      name: '__Host-stockflow_token',
      options: { httpOnly: true, secure: true, sameSite: 'strict', path: '/' },
    });
  });

  it('differs in development only in name and Secure', () => {
    expect(authCookieSettings('development')).toEqual({
      name: 'stockflow_token',
      options: { httpOnly: true, secure: false, sameSite: 'strict', path: '/' },
    });
  });
});

describe('environment variables', () => {
  it('accepts a valid production setup and keeps only the origin', () => {
    expect(envSchema.parse(production)).toMatchObject({ CLIENT_URL: 'https://stockflow.example', TRUST_PROXY_HOPS: 2 });
  });

  it.each([
    ['a missing JWT secret', { JWT_SECRET: undefined }, 'JWT_SECRET'],
    ['an empty JWT secret', { JWT_SECRET: '' }, 'JWT_SECRET'],
    ['a short JWT secret', { JWT_SECRET: 'x'.repeat(31) }, 'JWT_SECRET'],
    ['http in production', { CLIENT_URL: 'http://stockflow.example' }, 'CLIENT_URL'],
    ['a missing proxy setting in production', { TRUST_PROXY_HOPS: undefined }, 'TRUST_PROXY_HOPS'],
  ])('refuses %s', (_name, changes, variable) => {
    expect(problemsWith(changes)).toEqual([variable]);
  });
});
