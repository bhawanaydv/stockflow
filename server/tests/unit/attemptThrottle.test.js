import { beforeEach, describe, expect, it } from 'vitest';
import { AppError } from '../../src/utils/AppError.js';
import { createAttemptThrottle } from '../../src/utils/attemptThrottle.js';

const MINUTE = 60_000;
let time;
let delays;
let throttle;

beforeEach(() => {
  time = 0;
  delays = [];
  throttle = createAttemptThrottle({ now: () => time, sleep: async (ms) => delays.push(ms) });
});

// Returns the seconds to wait, or 0 if the attempt was allowed. Allowed attempts stay "failed".
async function attempt(source = 'attacker', account = 'user@example.com') {
  try {
    await throttle.start(source, account);
    return 0;
  } catch (err) {
    expect(err.statusCode).toBe(429);
    return err.retryAfter;
  }
}

describe('same source and account', () => {
  it('allows 5 failures, then blocks for longer and longer, up to 5 minutes', async () => {
    for (let i = 0; i < 5; i += 1) expect(await attempt()).toBe(0);

    const waits = [];
    for (let i = 0; i < 9; i += 1) {
      const seconds = await attempt();
      waits.push(seconds);
      time += seconds * 1000;
      expect(await attempt()).toBe(0); // allowed again after waiting
    }
    expect(waits).toEqual([5, 10, 20, 40, 80, 160, 300, 300, 300]);
  });

  it('does not extend a block when the attacker keeps trying', async () => {
    for (let i = 0; i < 5; i += 1) await attempt();
    for (let i = 0; i < 100; i += 1) expect(await attempt()).toBe(5);
  });

  it('counts parallel attempts immediately', async () => {
    const results = await Promise.all(Array.from({ length: 50 }, () => attempt()));
    expect(results.filter((seconds) => seconds === 0)).toHaveLength(5);
  });

  it('forgets failures after a success or 15 quiet minutes', async () => {
    for (let i = 0; i < 4; i += 1) await attempt();
    throttle.succeeded('attacker', 'user@example.com');
    for (let i = 0; i < 5; i += 1) expect(await attempt()).toBe(0);
    expect(await attempt()).toBe(5);

    time += 15 * MINUTE;
    for (let i = 0; i < 5; i += 1) expect(await attempt()).toBe(0);
  });
});

describe('one account attacked from many sources', () => {
  it('never blocks the real user, only slows the answer to at most 3 seconds', async () => {
    for (let i = 0; i < 1000; i += 1) await attempt(`bot-${i}`);
    delays.length = 0;
    expect(await attempt('home')).toBe(0);
    expect(delays).toEqual([3000]);
  });

  it('starts slowing after 10 failures and does not affect other accounts', async () => {
    for (let i = 0; i < 13; i += 1) await attempt(`bot-${i}`);
    expect(delays).toEqual([250, 500, 1000]);
    delays.length = 0;
    await attempt('bot-1', 'other@example.com');
    expect(delays).toEqual([]);
  });
});

describe('run', () => {
  const run = (check, ip = '203.0.113.1') => throttle.run(ip, 'user@example.com', check);
  const wrongPassword = async () => {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'x');
  };
  const databaseDown = async () => {
    throw new Error('Connection terminated unexpectedly');
  };

  it('counts refused passwords and passes on results and errors', async () => {
    expect(await run(async () => 'user')).toBe('user');
    for (let i = 0; i < 5; i += 1) await expect(run(wrongPassword)).rejects.toMatchObject({ statusCode: 401 });
    await expect(run(async () => 'user')).rejects.toMatchObject({ statusCode: 429, retryAfter: 5 });
  });

  it('takes back exactly the attempts that could not be checked', async () => {
    for (let i = 0; i < 4; i += 1) await run(wrongPassword).catch(() => {});
    for (let i = 0; i < 50; i += 1) await expect(run(databaseDown)).rejects.toThrow('terminated');
    expect(delays).toEqual([]);
    await expect(run(wrongPassword)).rejects.toMatchObject({ statusCode: 401 }); // the 5th failure
    await expect(run(wrongPassword)).rejects.toMatchObject({ statusCode: 429 });
  });

  it('groups IPv6 networks but keeps IPv4 addresses apart, also when written as IPv6', async () => {
    for (let i = 1; i <= 5; i += 1) await run(wrongPassword, `2001:db8:1:${i}::1`).catch(() => {});
    await expect(run(wrongPassword, '2001:db8:1:ff::1')).rejects.toMatchObject({ statusCode: 429 });
    for (let i = 1; i <= 5; i += 1) await run(wrongPassword, `::ffff:203.0.113.5`).catch(() => {});
    await expect(run(wrongPassword, '203.0.113.5')).rejects.toMatchObject({ statusCode: 429 });
    await expect(run(wrongPassword, '::ffff:203.0.113.6')).rejects.toMatchObject({ statusCode: 401 });
  });
});
