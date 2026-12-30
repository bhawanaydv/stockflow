import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../config/env.js';

export const TOKEN_LIFETIME_SECONDS = 24 * 60 * 60;
const ALGORITHM = 'HS256';
const ISSUER = 'stockflow-api';
const AUDIENCE = 'stockflow-web';

const claimsSchema = z.object({
  sub: z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(z.int().max(2_147_483_647)),
  ver: z.int().min(0),
  exp: z.int(), // jwt.verify only checks exp if it is present, so require it here
});

// The token says who the user is, not what they may do: role and status come from the database.
export function signToken(user) {
  return jwt.sign({ ver: user.tokenVersion }, env.JWT_SECRET, {
    algorithm: ALGORITHM,
    subject: String(user.id),
    issuer: ISSUER,
    audience: AUDIENCE,
    expiresIn: TOKEN_LIFETIME_SECONDS,
  });
}

// Returns { userId, tokenVersion }, or null if the token cannot be trusted.
export function verifyToken(token) {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, {
      algorithms: [ALGORITHM],
      issuer: ISSUER,
      audience: AUDIENCE,
      maxAge: TOKEN_LIFETIME_SECONDS,
    });
    const { sub, ver } = claimsSchema.parse(payload);
    return { userId: sub, tokenVersion: ver };
  } catch {
    return null;
  }
}
