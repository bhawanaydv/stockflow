import { prisma } from '../config/database.js';
import { publicUserFields } from '../modules/users/users.fields.js';
import { AppError } from '../utils/AppError.js';
import { readAuthCookie } from '../utils/authCookie.js';
import { logError } from '../utils/safeError.js';
import { verifyToken } from '../utils/token.js';

const notLoggedIn = () => new AppError(401, 'UNAUTHENTICATED', 'Please log in');

async function loadUser(userId) {
  try {
    return await prisma.user.findUnique({
      where: { id: userId },
      select: { ...publicUserFields, tokenVersion: true },
    });
  } catch (err) {
    // Not a 401: the login may be fine, we just cannot check it right now.
    logError('Could not load the logged-in user', err);
    throw new AppError(503, 'SERVICE_UNAVAILABLE', 'Please try again in a moment');
  }
}

// For the few routes a user must reach before choosing a new password.
export async function authenticateAllowingPasswordChange(req, res, next) {
  const claims = verifyToken(readAuthCookie(req));
  if (!claims) throw notLoggedIn();

  const user = await loadUser(claims.userId);
  if (!user || !user.isActive || user.tokenVersion !== claims.tokenVersion) throw notLoggedIn();

  req.user = user;
  next();
}

// Loads the user from the database on every request, so a changed role, warehouse or
// active status applies immediately, not when the token expires.
export async function authenticate(req, res, next) {
  await authenticateAllowingPasswordChange(req, res, () => {});
  if (req.user.mustChangePassword) {
    throw new AppError(403, 'PASSWORD_CHANGE_REQUIRED', 'Please choose a new password first');
  }
  next();
}
