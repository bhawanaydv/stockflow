import { randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import { env } from '../config/env.js';

// bcrypt ignores everything after 72 bytes, so longer passwords are not accepted.
export const MAX_PASSWORD_BYTES = 72;

// Each +1 doubles the work. Tests use the minimum to stay fast.
const COST = env.NODE_ENV === 'test' ? 4 : 12;

// Compared against when the email is unknown, so that login takes the same time.
const DUMMY_HASH = await bcrypt.hash(randomBytes(32).toString('hex'), COST);

export function hashPassword(password) {
  return bcrypt.hash(password, COST);
}

export async function verifyPassword(password, hash) {
  const matches = await bcrypt.compare(password, hash ?? DUMMY_HASH);
  return matches && Boolean(hash) && Buffer.byteLength(password) <= MAX_PASSWORD_BYTES;
}
