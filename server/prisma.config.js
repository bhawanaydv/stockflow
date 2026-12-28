import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// The Prisma CLI (migrations) uses the DIRECT connection.
// The running app uses the POOLED one, see src/config/database.js.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // process.env (not env()) so `prisma generate` works before .env exists.
  datasource: { url: process.env.DIRECT_URL ?? '' },
});
