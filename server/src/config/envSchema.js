import { z } from 'zod';

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(5001),
    // The only website allowed to change data. Reduced to its origin: scheme, host and port.
    CLIENT_URL: z
      .url({ protocol: /^https?$/ })
      .default('http://localhost:5173')
      .transform((url) => new URL(url).origin),
    DATABASE_URL: z.string().startsWith('postgres', 'must be a PostgreSQL connection string'),
    JWT_SECRET: z.string().min(32, 'must have at least 32 characters; run "npm run jwt:secret"'),
    // How many proxies in front of Express may be trusted to report the visitor's IP.
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).optional(),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return;
    if (!env.CLIENT_URL.startsWith('https://')) {
      ctx.addIssue({ code: 'custom', path: ['CLIENT_URL'], message: 'must use https in production' });
    }
    if (env.TRUST_PROXY_HOPS === undefined) {
      ctx.addIssue({ code: 'custom', path: ['TRUST_PROXY_HOPS'], message: 'must be set in production' });
    }
  });
