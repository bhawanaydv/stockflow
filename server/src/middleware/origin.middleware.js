import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];
const ALLOWED_ORIGINS = [env.CLIENT_URL];

// CSRF protection. Browsers add Origin to every request that changes data, and a page cannot
// fake it. Missing, "null" and unknown origins are refused. Only exact matches are allowed.
export function requireTrustedOrigin(req, res, next) {
  if (SAFE_METHODS.includes(req.method) || ALLOWED_ORIGINS.includes(req.get('Origin'))) {
    return next();
  }
  next(new AppError(403, 'UNTRUSTED_ORIGIN', 'Request origin is not allowed'));
}
