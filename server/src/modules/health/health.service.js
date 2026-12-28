import { prisma } from '../../config/database.js';
import { AppError } from '../../utils/AppError.js';

export async function checkDatabase() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return { database: 'connected' };
  } catch (err) {
    console.error('Database health check failed:', err.message);
    throw new AppError(503, 'DATABASE_UNAVAILABLE', 'Database is not reachable');
  }
}
