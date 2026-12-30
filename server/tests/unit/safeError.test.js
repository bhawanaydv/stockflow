import net from 'node:net';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { describeError, isDatabaseUnavailable, logError } from '../../src/utils/safeError.js';

afterEach(() => vi.restoreAllMocks());

async function errorFrom(port, action = (prisma) => prisma.user.count(), host = '127.0.0.1') {
  const adapter = new PrismaPg({
    connectionString: `postgresql://u:p@${host}:${port}/x`, connectionTimeoutMillis: 200,
  });
  return action(new PrismaClient({ adapter })).then(() => null, (err) => err);
}

describe('isDatabaseUnavailable', () => {
  // "localhost" often has two addresses, like most cloud hosts. Prisma then gives other errors.
  it.each(['127.0.0.1', 'localhost'])('recognises a refused connection to %s in every kind of query', async (host) => {
    const actions = [
      (prisma) => prisma.user.count(),
      (prisma) => prisma.$queryRaw`SELECT 1`,
      (prisma) => prisma.$transaction(async () => {}),
    ];
    for (const action of actions) {
      expect(isDatabaseUnavailable(await errorFrom(1, action, host))).toBe(true);
    }
  });

  it('recognises a server that never answers', async () => {
    const sockets = [];
    const silent = net.createServer((socket) => sockets.push(socket));
    await new Promise((resolve) => silent.listen(0, '127.0.0.1', resolve));
    expect(isDatabaseUnavailable(await errorFrom(silent.address().port))).toBe(true);
    sockets.forEach((socket) => socket.destroy());
    silent.close();
  });

  it.each([
    ['a duplicate value', { code: 'P2002' }],
    ['a bug in our code', new TypeError('x is undefined')],
    ['nothing', undefined],
  ])('does not hide %s', (_name, err) => {
    expect(isDatabaseUnavailable(err)).toBe(false);
  });
});

// Talks like PostgreSQL just enough to refuse every connection. No database is involved.
async function errorFromServer(onConnection, action) {
  const sockets = [];
  const server = net.createServer((socket) => {
    sockets.push(socket);
    socket.on('error', () => {});
    onConnection(socket);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    return await errorFrom(server.address().port, action);
  } finally {
    sockets.forEach((socket) => socket.destroy());
    server.close();
  }
}

function refuseWith(code) {
  const fields = Buffer.from(`SFATAL\0VFATAL\0C${code}\0MSECRET\0\0`);
  const header = Buffer.alloc(5);
  header.write('E');
  header.writeInt32BE(fields.length + 4, 1);
  return (socket) => socket.once('data', () => socket.end(Buffer.concat([header, fields])));
}

describe('isDatabaseUnavailable: errors made by the real Prisma client and driver', () => {
  it.each([
    ['08006', 'connection failure', true],
    ['53300', 'too many connections', true],
    ['53100', 'disk full', true],
    ['57P01', 'shutting down', true],
    ['57P03', 'starting up', true],
    ['3D000', 'database does not exist', true],
    ['28P01', 'wrong database password', true],
    ['57014', 'query cancelled', false],
    ['42P01', 'missing table', false],
    ['42501', 'no permission on a table', false],
    ['XX000', 'internal error', false],
  ])('PostgreSQL %s (%s): %s', async (code, _meaning, expected) => {
    const err = await errorFromServer(refuseWith(code));
    expect(err.meta.driverAdapterError.cause.originalCode).toBe(code);
    expect(isDatabaseUnavailable(err)).toBe(expected);
  });

  it('a server that hangs up', async () => {
    expect(isDatabaseUnavailable(await errorFromServer((socket) => socket.end()))).toBe(true);
    expect(isDatabaseUnavailable(await errorFromServer((socket) => socket.resetAndDestroy()))).toBe(true);
  });

  it('no free connection in the pool', async () => {
    const waitForPool = (prisma) => {
      const queries = Array.from({ length: 30 }, () => prisma.user.count());
      queries.forEach((query) => query.catch(() => {}));
      return queries.at(-1);
    };
    const err = await errorFromServer(() => {}, waitForPool);
    expect(err.message).toContain('timeout exceeded when trying to connect');
    expect(isDatabaseUnavailable(err)).toBe(true);
  });

  it('a transaction that cannot start in time', async () => {
    const err = await errorFromServer(() => {}, (prisma) => prisma.$transaction(async () => {}, { maxWait: 50 }));
    expect(err.code).toBe('P2028');
    expect(isDatabaseUnavailable(err)).toBe(true);
  });
});

// Hard to cause here, so these only copy the documented shape of the errors.
it.each([
  { code: 'P2024' },
  { code: 'EHOSTUNREACH' },
  { code: 'ENETUNREACH' },
  { code: 'EAI_AGAIN' },
  { code: 'EPIPE' },
  { code: 'P2010', meta: { driverAdapterError: { cause: { kind: 'TlsConnectionError' } } } },
])('isDatabaseUnavailable accepts %j', (err) => {
  expect(isDatabaseUnavailable(err)).toBe(true);
});

describe('logError', () => {
  function logOf(err) {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    logError('Test', err);
    return spy.mock.calls.flat().join('\n');
  }

  it('never prints the message, even if it looks like a stack line', () => {
    const output = logOf(new Error('SECRET\n    at SECRET (file.js:1:1)\nSECRET'));
    expect(output).toMatch(/^Test: Error\n\s+at .*safeError\.test\.js/);
    expect(output).not.toContain('SECRET');
  });

  it('prints codes, but not other properties', () => {
    const err = Object.assign(new Error('SECRET'), {
      code: 'P2010',
      meta: { driverAdapterError: { cause: { originalCode: '22P02', originalMessage: 'SECRET' } } },
    });
    expect(describeError(err)).toBe('Error P2010 22P02');
    expect(logOf(err)).not.toContain('SECRET');
  });

  it.each([undefined, null, 'SECRET', {}])('survives a thrown %s', (thrown) => {
    expect(logOf(thrown)).toBe('Test: Unknown error');
  });
});
