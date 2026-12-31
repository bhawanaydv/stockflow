import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/role.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import * as controller from './products.controller.js';
import {
  createProductSchema, createVariantSchema, listProductsSchema, productIdSchema, replaceImagesSchema,
  updateProductSchema, updateVariantSchema, variantIdSchema,
} from './products.validation.js';

const canView = [authenticate, requireRole('ADMIN', 'INVENTORY_MANAGER', 'WAREHOUSE_STAFF')];
const canManage = [authenticate, requireRole('ADMIN', 'INVENTORY_MANAGER')];

// For staff only. Customers get their own endpoints with the storefront (Phase 7).
export const productsRouter = Router();
const params = productIdSchema;

productsRouter.get('/', canView, validate({ query: listProductsSchema }), controller.list);
productsRouter.get('/:id', canView, validate({ params }), controller.get);
productsRouter.post('/', canManage, validate({ body: createProductSchema }), controller.create);
productsRouter.patch('/:id', canManage, validate({ params, body: updateProductSchema }), controller.update);
productsRouter.delete('/:id', canManage, validate({ params }), controller.remove);
productsRouter.put('/:id/images', canManage, validate({ params, body: replaceImagesSchema }), controller.replaceImages);

productsRouter.post('/:id/variants', canManage, validate({ params, body: createVariantSchema }), controller.addVariant);
productsRouter.patch(
  '/:id/variants/:variantId',
  canManage,
  validate({ params: variantIdSchema, body: updateVariantSchema }),
  controller.updateVariant,
);
productsRouter.delete(
  '/:id/variants/:variantId', canManage, validate({ params: variantIdSchema }), controller.removeVariant,
);
