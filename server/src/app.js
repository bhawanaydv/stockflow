import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';
import { requireTrustedOrigin } from './middleware/origin.middleware.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { categoriesRouter } from './modules/categories/categories.routes.js';
import { healthRouter } from './modules/health/health.routes.js';
import { inventoryRouter, stockMovementsRouter } from './modules/inventory/inventory.routes.js';
import { productsRouter } from './modules/products/products.routes.js';
import { createUsersRouter } from './modules/users/users.routes.js';
import { warehousesRouter } from './modules/warehouses/warehouses.routes.js';

// A function, so every app (and every test) starts with its own empty rate limiters.
export function createApp() {
  const app = express();
  app.set('trust proxy', env.TRUST_PROXY_HOPS ?? 0);

  // No CORS headers on purpose: the browser reaches the API through the frontend's own
  // origin (Vite proxy or Vercel rewrite), so no other website needs to read responses.
  app.use(helmet());
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store'); // responses are personal; proxies must not keep them
    next();
  });
  app.use('/api', requireTrustedOrigin);
  app.use(cookieParser());
  app.use(express.json());

  app.use('/api/health', healthRouter);
  app.use('/api/auth', createAuthRouter());
  app.use('/api/users', createUsersRouter());
  app.use('/api/categories', categoriesRouter);
  app.use('/api/products', productsRouter);
  app.use('/api/warehouses', warehousesRouter);
  app.use('/api/inventory', inventoryRouter);
  app.use('/api/stock-movements', stockMovementsRouter);

  // Keep these last: they handle whatever no route above handled.
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
