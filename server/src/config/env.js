import dotenv from 'dotenv';
import { envSchema } from './envSchema.js';

dotenv.config({ quiet: true });

const result = envSchema.safeParse(process.env);

if (!result.success) {
  // Print variable names and reasons only, never the values.
  const problems = result.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
  console.error(`Invalid environment variables:\n${problems.join('\n')}`);
  console.error('Copy server/.env.example to server/.env and fill in the values.');
  process.exit(1);
}

export const env = result.data;
