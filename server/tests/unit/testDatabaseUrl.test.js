import { describe, expect, it } from 'vitest';
import { assertSafeTestUrl } from '../database/support/testDatabaseUrl.js';

const safeUrl = 'postgresql://postgres:secret@localhost:5432/stockflow_test';

describe('assertSafeTestUrl', () => {
  it('accepts a local test database', () => {
    const protectedUrls = {
      DATABASE_URL: 'postgresql://u:p@ep-a-pooler.region.aws.neon.tech/stockflow',
      DIRECT_URL: 'postgresql://u:p@localhost:5432/stockflow',
    };
    expect(assertSafeTestUrl(safeUrl, protectedUrls)).toBe(safeUrl);
  });

  it.each([undefined, ''])('rejects a missing URL (%j) even if the other URLs are set', (url) => {
    expect(() => assertSafeTestUrl(url, { DATABASE_URL: safeUrl })).toThrow('not set');
  });

  it.each(['DATABASE_URL', 'DIRECT_URL'])('rejects the same database as %s', (name) => {
    expect(() => assertSafeTestUrl(safeUrl, { [name]: safeUrl })).toThrow(`same database as ${name}`);
    // Same database written differently: other user, other local name, default port.
    const sameDatabase = 'postgres://other:pw@127.0.0.1/stockflow_test';
    expect(() => assertSafeTestUrl(safeUrl, { [name]: sameDatabase })).toThrow(`same database as ${name}`);
  });

  it.each([
    ['a Neon host', 'postgresql://u:p@ep-a.region.aws.neon.tech/stockflow_test', 'localhost'],
    ['a host that only looks local', 'postgresql://u:p@localhost.example.com/stockflow_test', 'localhost'],
    ['a hidden host option', `${safeUrl}?host=ep-a.region.aws.neon.tech`, 'query parameters'],
    ['a database not named as a test database', 'postgresql://u:p@localhost/stockflow', '_test'],
  ])('rejects %s', (_name, url, message) => {
    expect(() => assertSafeTestUrl(url)).toThrow(message);
  });

  it('does not reveal the value of an invalid URL', () => {
    expect(() => assertSafeTestUrl('not a url with secret')).toThrow(/^TEST_DATABASE_URL is not a valid URL$/);
  });
});
