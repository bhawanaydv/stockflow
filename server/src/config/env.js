import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5001),
  CLIENT_URL: z.url().default('http://localhost:5173'),
  DATABASE_URL: z.string().startsWith('postgres', 'must be a PostgreSQL connection string'),
});

const result = envSchema.safeParse(process.env);

if (!result.success) {
  // Print variable names and reasons only, never the values.
  const problems = result.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
  console.error(`Invalid environment variables:\n${problems.join('\n')}`);
  console.error('Copy server/.env.example to server/.env and fill in the values.');
  process.exit(1);
}

export const env = result.data;
