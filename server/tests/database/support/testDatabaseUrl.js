import fs from 'node:fs';
import dotenv from 'dotenv';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

function parse(name, value) {
  try {
    const url = new URL(value);
    return {
      url,
      isLocal: LOCAL_HOSTS.includes(url.hostname),
      port: url.port || '5432',
      database: decodeURIComponent(url.pathname.slice(1)),
    };
  } catch {
    // Do not include the value: it may contain a password.
    throw new Error(`${name} is not a valid URL`);
  }
}

// Returns testUrl if it is safe to use, otherwise throws.
// protectedUrls: { DATABASE_URL, DIRECT_URL }, used only for comparison.
export function assertSafeTestUrl(testUrl, protectedUrls = {}) {
  if (!testUrl) {
    throw new Error('TEST_DATABASE_URL is not set. See server/tests/README.md');
  }
  const test = parse('TEST_DATABASE_URL', testUrl);

  for (const [name, value] of Object.entries(protectedUrls)) {
    if (!value) continue;
    const other = parse(name, value);
    const sameServer = (test.isLocal && other.isLocal) || test.url.hostname === other.url.hostname;
    if (sameServer && test.port === other.port && test.database === other.database) {
      throw new Error(`TEST_DATABASE_URL points to the same database as ${name}`);
    }
  }

  if (!test.isLocal) {
    throw new Error('TEST_DATABASE_URL must point to localhost');
  }
  // Options such as ?host= could silently redirect the connection to another server.
  if (test.url.search) {
    throw new Error('TEST_DATABASE_URL must not contain query parameters');
  }
  if (!test.database.endsWith('_test')) {
    throw new Error('The TEST_DATABASE_URL database name must end with "_test"');
  }
  return testUrl;
}

// Reads the shell first, then server/.env. The other URLs are never used to connect.
export function loadTestDatabaseUrl() {
  const file = fs.existsSync('.env') ? dotenv.parse(fs.readFileSync('.env')) : {};
  const testUrl = process.env.TEST_DATABASE_URL ?? file.TEST_DATABASE_URL;

  for (const source of [file, process.env]) {
    assertSafeTestUrl(testUrl, { DATABASE_URL: source.DATABASE_URL, DIRECT_URL: source.DIRECT_URL });
  }
  return testUrl;
}
