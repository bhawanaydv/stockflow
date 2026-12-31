import request from 'supertest';
import { expect } from 'vitest';
import { createTestDatabase } from './testDatabase.js';

const ORIGIN = 'http://localhost:5173';
const COOKIE = 'stockflow_token';

export const PASSWORD = 'correct-password';

// Starts the real app on its own temporary database. The application code is imported here,
// after DATABASE_URL is set, because it connects to whatever the variable says at that time.
export async function createTestApp(connectionInfo) {
  const database = await createTestDatabase(connectionInfo);
  process.env.DATABASE_URL = database.url;
  const { createApp } = await import('../../../src/app.js');
  const { prisma } = await import('../../../src/config/database.js');
  const { hashPassword } = await import('../../../src/utils/password.js');
  const { signToken } = await import('../../../src/utils/token.js');
  const passwordHash = await hashPassword(PASSWORD);

  let app = createApp();
  let nextUser = 1;

  return {
    prisma,

    // New app = empty rate limiters. With proxyHops, X-Forwarded-For sets the client's IP.
    restart({ proxyHops = 0 } = {}) {
      app = createApp();
      app.set('trust proxy', proxyHops);
    },

    // Sends a request the way the frontend does. `token` is the login cookie's value.
    send(method, path, { token, body, ip } = {}) {
      const req = request(app)[method](`/api${path}`).set('Origin', ORIGIN);
      if (token) req.set('Cookie', `${COOKIE}=${token}`);
      if (ip) req.set('X-Forwarded-For', ip);
      return body ? req.send(body) : req;
    },

    createUser(values = {}) {
      const number = nextUser++;
      return prisma.user.create({
        data: { name: `User ${number}`, email: `user${number}@example.com`, passwordHash, ...values },
      });
    },

    createWarehouse(code, values = {}) {
      return prisma.warehouse.create({
        data: { code, name: code, addressLine: 'Street 1', city: 'City', state: 'State', pincode: '110001', ...values },
      });
    },

    signToken,

    // Plain SQL on the test database, for what the API cannot do.
    connect: () => database.connect(),

    // Makes a race predictable: takes a lock first, starts the actions one by one, each as
    // soon as the previous one is stuck behind the lock, and then lets them all go.
    async runBehindLock(lockSql, actions) {
      const holder = await database.connect();
      const observer = await database.connect();
      await holder.query('BEGIN');
      await holder.query(lockSql);
      const countWaiting = async () => {
        const { rowCount } = await observer.query(
          `SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
        );
        return rowCount;
      };
      const running = [];
      try {
        for (const action of actions) {
          running.push(Promise.resolve(action())); // supertest starts only when it is resolved
          await expect.poll(countWaiting, { timeout: 5_000 }).toBe(running.length);
        }
      } finally {
        await holder.query('COMMIT');
      }
      return Promise.allSettled(running);
    },

    async stop() {
      await prisma.$disconnect();
      await database.drop();
    },
  };
}

export function setCookieHeader(res) {
  return res.headers['set-cookie']?.[0];
}

export function tokenFrom(res) {
  return setCookieHeader(res)?.match(new RegExp(`^${COOKIE}=([^;]*)`))[1];
}
