import { prisma } from '../../config/database.js';
import { AppError } from '../../utils/AppError.js';
import { hashPassword, verifyPassword } from '../../utils/password.js';
import { insertUser } from '../users/users.service.js';

export async function registerCustomer({ password, ...input }) {
  const passwordHash = await hashPassword(password);
  return insertUser(prisma, { ...input, passwordHash, role: 'CUSTOMER' });
}

export async function login({ email, password }) {
  const user = await prisma.user.findUnique({ where: { email } });
  const passwordMatches = await verifyPassword(password, user?.passwordHash);
  // One answer for unknown email, wrong password and inactive account.
  if (!passwordMatches || !user.isActive) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }
  return user;
}

export async function revokeAllTokens(userId) {
  await prisma.user.update({ where: { id: userId }, data: { tokenVersion: { increment: 1 } } });
}
