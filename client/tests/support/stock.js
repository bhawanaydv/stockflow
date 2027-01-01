import { delhi, pune } from './people.js';
import { makeUser, ok, renderApp } from './renderApp.jsx';

const place = ({ id, code, name }) => ({ id, code, name });
export const row = {
  id: 51, onHand: 20, reserved: 3, damaged: 2, available: 15, reorderThreshold: 5, isLowStock: false, stockVersion: 10,
  variant: { id: 11, sku: 'TSH-BLU-M', name: 'Blue / M', isActive: true }, product: { id: 7, name: 'Cotton T-Shirt' }, warehouse: place(delhi),
};
export const lowRow = {
  ...row, id: 52, onHand: 1, reserved: 0, damaged: 0, available: 1, isLowStock: true, stockVersion: 8,
  variant: { ...row.variant, id: 12, sku: 'TSH-RED-M', name: 'Red / M' }, warehouse: place(pune),
};
export const stockOf = (inventory, values) => ok({ inventory, page: 1, pageSize: 20, total: inventory.length, ...values });
export const CURRENT = 'get /inventory?variantId=11&warehouseId=1'; // what a dialog loads for `row`

export const entry = {
  id: 11, type: 'DAMAGE', onHandDelta: 0, reservedDelta: 0, damagedDelta: 2, reason: 'Broken', createdAt: '2026-12-31T20:00:00.000Z',
  goodsReceiptId: null, orderId: null, transferId: null, returnId: null,
  variant: { id: 11, sku: 'TSH-BLU-M', name: 'Blue / M', product: row.product }, warehouse: row.warehouse, createdBy: { id: 2, name: 'Ravi' },
};
export const historyOf = (movements, values) => ok({ movements, page: 1, pageSize: 20, total: movements.length, ...values });
export const saved = (values) => ok({ stock: { ...row, stockVersion: 11 }, movementId: 11, changed: true, alreadyApplied: false, ...values });

// Warehouse staff get no answer for /warehouses, so a page that asks for it fails the test.
export const openAs = (role, path, answers) => renderApp({
  path, user: makeUser({ role, warehouseId: role === 'WAREHOUSE_STAFF' ? 1 : null }),
  answers: {
    ...(role !== 'WAREHOUSE_STAFF' && { 'get /warehouses': ok({ warehouses: [delhi, pune] }) }),
    'get /inventory': stockOf([row, lowRow]), [CURRENT]: stockOf([row]), 'get /stock-movements': historyOf([entry]), ...answers,
  },
});
