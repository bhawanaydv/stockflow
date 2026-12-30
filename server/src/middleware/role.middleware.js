import { AppError } from '../utils/AppError.js';

// Use after authenticate(): router.get('/', authenticate, requireRole('ADMIN'), handler)
export function requireRole(...roles) {
  return (req, res, next) => {
    if (roles.includes(req.user.role)) return next();
    next(new AppError(403, 'FORBIDDEN', 'You do not have permission to do this'));
  };
}
