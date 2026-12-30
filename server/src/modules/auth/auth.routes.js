import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { authenticateAllowingPasswordChange } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { AppError } from '../../utils/AppError.js';
import { createAttemptThrottle } from '../../utils/attemptThrottle.js';
import * as controller from './auth.controller.js';
import { loginSchema, registerSchema } from './auth.validation.js';

// Limits one IP that tries many accounts, and the CPU time spent on bcrypt.
function createIpLimiter() {
  return rateLimit({
    windowMs: 15 * 60_000,
    limit: 100,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res, next) =>
      next(new AppError(429, 'TOO_MANY_REQUESTS', 'Too many requests. Please try again later.')),
  });
}

export function createAuthRouter() {
  const router = Router();
  const ipLimiter = createIpLimiter(); // shared by login and register

  router.post('/register', ipLimiter, validate({ body: registerSchema }), controller.register);
  router.post(
    '/login',
    ipLimiter,
    validate({ body: loginSchema }),
    controller.createLoginHandler(createAttemptThrottle()),
  );
  router.post('/logout', controller.logout);
  router.post('/logout-all', authenticateAllowingPasswordChange, controller.logoutAll);
  router.get('/me', authenticateAllowingPasswordChange, controller.me);
  return router;
}
