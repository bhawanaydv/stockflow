import { Router } from 'express';
import { authenticate, authenticateAllowingPasswordChange } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/role.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { createAttemptThrottle } from '../../utils/attemptThrottle.js';
import * as controller from './users.controller.js';
import {
  changePasswordSchema, createStaffSchema, listUsersSchema, resetPasswordSchema,
  updateMeSchema, updateUserSchema, userIdSchema,
} from './users.validation.js';

export function createUsersRouter() {
  const router = Router();
  const adminOnly = [authenticate, requireRole('ADMIN')];

  // "/me" routes come first, so "me" is never read as an :id.
  router.patch('/me', authenticate, validate({ body: updateMeSchema }), controller.updateMe);
  router.patch(
    '/me/password',
    authenticateAllowingPasswordChange,
    validate({ body: changePasswordSchema }),
    controller.createChangePasswordHandler(createAttemptThrottle()),
  );

  router.get('/', adminOnly, validate({ query: listUsersSchema }), controller.list);
  router.post('/', adminOnly, validate({ body: createStaffSchema }), controller.create);
  router.patch('/:id', adminOnly, validate({ params: userIdSchema, body: updateUserSchema }), controller.update);
  router.post(
    '/:id/reset-password',
    adminOnly,
    validate({ params: userIdSchema, body: resetPasswordSchema }),
    controller.resetPassword,
  );
  return router;
}
