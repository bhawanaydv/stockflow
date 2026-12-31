import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/role.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import * as controller from './warehouses.controller.js';
import { createWarehouseSchema, updateWarehouseSchema, warehouseIdSchema } from './warehouses.validation.js';

const canView = [authenticate, requireRole('ADMIN', 'INVENTORY_MANAGER')];
const canManage = [authenticate, requireRole('ADMIN')];
const params = warehouseIdSchema;

export const warehousesRouter = Router();

warehousesRouter.get('/', canView, controller.list);
warehousesRouter.post('/', canManage, validate({ body: createWarehouseSchema }), controller.create);
warehousesRouter.patch('/:id', canManage, validate({ params, body: updateWarehouseSchema }), controller.update);
warehousesRouter.delete('/:id', canManage, validate({ params }), controller.remove);
