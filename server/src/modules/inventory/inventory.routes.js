import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/role.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import * as controller from './inventory.controller.js';
import {
  countSchema, damageSchema, inventoryIdSchema, listInventorySchema, listMovementsSchema, staffDamageSchema,
  thresholdSchema, writeOffSchema,
} from './inventory.validation.js';

const adminOnly = [authenticate, requireRole('ADMIN')];
const canManage = [authenticate, requireRole('ADMIN', 'INVENTORY_MANAGER')];
const allStaff = [authenticate, requireRole('ADMIN', 'INVENTORY_MANAGER', 'WAREHOUSE_STAFF')];

// Staff may not choose a warehouse, so their request has a different shape.
function validateDamage(req, res, next) {
  const body = req.user.role === 'WAREHOUSE_STAFF' ? staffDamageSchema : damageSchema;
  validate({ body })(req, res, next);
}

export const inventoryRouter = Router();

inventoryRouter.get('/', allStaff, validate({ query: listInventorySchema }), controller.list);
inventoryRouter.get('/mismatches', adminOnly, controller.listMismatches);
inventoryRouter.post('/counts', canManage, validate({ body: countSchema }), controller.count);
inventoryRouter.post('/damage', allStaff, validateDamage, controller.reportDamage);
inventoryRouter.post('/write-offs', canManage, validate({ body: writeOffSchema }), controller.writeOff);
inventoryRouter.patch(
  '/:id', canManage, validate({ params: inventoryIdSchema, body: thresholdSchema }), controller.updateThreshold,
);

export const stockMovementsRouter = Router();
stockMovementsRouter.get('/', allStaff, validate({ query: listMovementsSchema }), controller.listMovements);
