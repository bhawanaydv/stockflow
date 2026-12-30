import { setTimeout as wait } from 'node:timers/promises';
import { ipKeyGenerator } from 'express-rate-limit';
import { AppError } from './AppError.js';

const FREE_ATTEMPTS = 5;
const FIRST_BLOCK_MS = 5_000;
const MAX_BLOCK_MS = 5 * 60_000;
const SLOW_DOWN_AFTER = 10;
const FIRST_DELAY_MS = 250;
const MAX_DELAY_MS = 3_000;
const FORGET_AFTER_MS = 15 * 60_000;
const MAX_ENTRIES = 10_000;

// Counts recent failures per key. Old keys are dropped, so memory use stays limited.
class FailureCounter {
  #entries = new Map();

  constructor(now) {
    this.now = now;
  }

  get(key) {
    const entry = this.#entries.get(key);
    if (entry && this.now() - entry.lastAt >= FORGET_AFTER_MS) {
      this.#entries.delete(key);
      return undefined;
    }
    return entry;
  }

  add(key) {
    const entry = this.get(key) ?? { count: 0, blockedUntil: 0 };
    entry.count += 1;
    entry.lastAt = this.now();
    // Re-insert, so the first key in the Map is always the least recently used one.
    this.#entries.delete(key);
    this.#entries.set(key, entry);
    if (this.#entries.size > MAX_ENTRIES) {
      this.#entries.delete(this.#entries.keys().next().value);
    }
    return entry;
  }

  // Takes back one add(), as if that attempt never happened.
  undo(key, entry) {
    entry.count -= 1;
    if (entry.count === 0 && this.#entries.get(key) === entry) this.#entries.delete(key);
  }

  clear(key) {
    this.#entries.delete(key);
  }
}

// Slows down password guessing without letting an attacker lock someone else out:
// - same source + same account: after 5 failures, short blocks of 5s, 10s, 20s ... up to 5 min
// - same account from many sources: answers get slower (up to 3s) but are never refused
//
// Kept in memory: a restart clears it, and several server instances would count separately.
export function createAttemptThrottle({ now = Date.now, sleep = wait } = {}) {
  const bySourceAndAccount = new FailureCounter(now);
  const byAccount = new FailureCounter(now);
  // One IPv6 user can have billions of addresses, so their whole network is one source.
  const pairKey = (ip, account) => `${ipKeyGenerator(ip)}|${account}`;

  const throttle = {
    // Runs a password check with throttling. Only a refused password counts as a failure:
    // if the check itself breaks, for example because the database is down, it is not counted.
    async run(ip, account, checkPassword) {
      const undo = await throttle.start(ip, account);
      try {
        const result = await checkPassword();
        throttle.succeeded(ip, account);
        return result;
      } catch (err) {
        if (!(err instanceof AppError)) undo();
        throw err;
      }
    },

    // Call before checking the password. The attempt counts as failed until succeeded()
    // is called, so many parallel requests cannot slip past the limit.
    // Returns a function that takes this attempt back.
    async start(ip, account) {
      const key = pairKey(ip, account);
      const blockedFor = (bySourceAndAccount.get(key)?.blockedUntil ?? 0) - now();
      if (blockedFor > 0) {
        throw new AppError(429, 'TOO_MANY_ATTEMPTS', 'Too many attempts. Please wait and try again.', {
          retryAfter: Math.ceil(blockedFor / 1000),
        });
      }

      const pair = bySourceAndAccount.add(key);
      let ownBlock;
      if (pair.count >= FREE_ATTEMPTS) {
        ownBlock = now() + Math.min(FIRST_BLOCK_MS * 2 ** (pair.count - FREE_ATTEMPTS), MAX_BLOCK_MS);
        pair.blockedUntil = ownBlock;
      }

      const total = byAccount.add(account);
      const { count } = total;
      if (count > SLOW_DOWN_AFTER) {
        await sleep(Math.min(FIRST_DELAY_MS * 2 ** (count - SLOW_DOWN_AFTER - 1), MAX_DELAY_MS));
      }

      return function undo() {
        bySourceAndAccount.undo(key, pair);
        if (pair.blockedUntil === ownBlock) pair.blockedUntil = 0;
        byAccount.undo(account, total);
      };
    },

    succeeded(ip, account) {
      bySourceAndAccount.clear(pairKey(ip, account));
      byAccount.clear(account);
    },
  };
  return throttle;
}
