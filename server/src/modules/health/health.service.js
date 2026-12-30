import { prisma } from '../../config/database.js';
import { AppError } from '../../utils/AppError.js';
import { logError } from '../../utils/safeError.js';

export async function checkDatabase() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return { database: 'connected' };
  } catch (err) {
    logError('Database health check failed', err);
    throw new AppError(503, 'DATABASE_UNAVAILABLE', 'Database is not reachable');
  }
}
