import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { env } from './env.js';

const adapter = new PrismaPg({
  connectionString: env.DATABASE_URL,
  // Neon can suspend when idle; allow time for it to wake up.
  connectionTimeoutMillis: 10_000,
});

// One shared client for the whole app, so we do not open extra connection pools.
export const prisma = new PrismaClient({ adapter });
