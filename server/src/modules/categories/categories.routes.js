import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/role.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import * as controller from './categories.controller.js';
import { categoryIdSchema, createCategorySchema, updateCategorySchema } from './categories.validation.js';

const canView = [authenticate, requireRole('ADMIN', 'INVENTORY_MANAGER', 'WAREHOUSE_STAFF')];
const canManage = [authenticate, requireRole('ADMIN', 'INVENTORY_MANAGER')];

export const categoriesRouter = Router();

categoriesRouter.get('/', canView, controller.list);
categoriesRouter.post('/', canManage, validate({ body: createCategorySchema }), controller.create);
categoriesRouter.patch(
  '/:id', canManage, validate({ params: categoryIdSchema, body: updateCategorySchema }), controller.update,
);
categoriesRouter.delete('/:id', canManage, validate({ params: categoryIdSchema }), controller.remove);
