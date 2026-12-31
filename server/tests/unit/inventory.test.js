import { describe, expect, it } from 'vitest';
import {
  countSchema, damageSchema, listInventorySchema, listMovementsSchema, staffDamageSchema, thresholdSchema, writeOffSchema,
} from '../../src/modules/inventory/inventory.validation.js';
import { createWarehouseSchema, updateWarehouseSchema } from '../../src/modules/warehouses/warehouses.validation.js';

const accepts = (schema, value) => schema.safeParse(value).success;
const target = { warehouseId: 1, variantId: 2, expectedVersion: 0 };
const count = { ...target, countedOnHand: 10, countedDamaged: 2, reason: 'Stock count' };
const damage = { ...target, quantity: 1, reason: 'Broken' };

describe('stock count', () => {
  it.each([[{}], [{ countedOnHand: 0, countedDamaged: 0 }], [{ countedDamaged: 10 }], [{ expectedVersion: 55 }]])(
    'accepts %j', (change) => expect(accepts(countSchema, { ...count, ...change })).toBe(true),
  );
  it.each([
    [{ countedDamaged: 11 }], [{ countedOnHand: -1 }], [{ countedOnHand: 1.5 }], [{ countedOnHand: '10' }],
    [{ countedOnHand: null }], [{ countedOnHand: 1_000_001 }], [{ countedDamaged: undefined }], [{ expectedVersion: -1 }],
    [{ expectedVersion: undefined }], [{ expectedVersion: null }], [{ expectedVersion: 1.5 }], [{ reason: 'Broken' }],
    [{ reason: 'my password' }], [{ reason: undefined }], [{ reserved: 0 }], [{ warehouseId: undefined }], [{ variantId: 0 }],
  ])('rejects %j', (change) => expect(accepts(countSchema, { ...count, ...change })).toBe(false));
});

describe('damage and write-off', () => {
  it.each([[{ quantity: 0 }], [{ quantity: -1 }], [{ quantity: '1' }], [{ reason: 'Other' }], [{ createdById: 1 }]])(
    'rejects %j', (change) => {
      expect(accepts(damageSchema, { ...damage, ...change })).toBe(false);
      expect(accepts(writeOffSchema, { ...damage, reason: 'Thrown away', ...change })).toBe(false);
    },
  );
  it('has different reasons', () => {
    expect(accepts(damageSchema, damage)).toBe(true);
    expect(accepts(writeOffSchema, damage)).toBe(false);
    expect(accepts(writeOffSchema, { ...damage, reason: 'Thrown away' })).toBe(true);
  });
  it('staff cannot send a warehouse, managers must', () => {
    const { warehouseId, ...forStaff } = damage;
    expect(accepts(staffDamageSchema, forStaff)).toBe(true);
    expect(accepts(staffDamageSchema, { ...forStaff, warehouseId })).toBe(false);
    expect(accepts(damageSchema, forStaff)).toBe(false);
  });
});

describe('lists and low-stock level', () => {
  it('has safe defaults', () => expect(listInventorySchema.parse({})).toEqual({ page: 1, pageSize: 20 }));
  it('needs a time zone, because a day depends on it', () => {
    expect(listMovementsSchema.parse({ from: '2026-12-31T00:00:00+05:30' }).from.toISOString()).toBe('2026-12-30T18:30:00.000Z');
    for (const from of ['2026-12-31', '2026-12-31T00:00:00', 'yesterday']) expect(accepts(listMovementsSchema, { from })).toBe(false);
  });
  it.each([[{ type: 'SALE' }], [{ pageSize: '101' }], [{ from: '2026-12-31T00:00:00Z', to: '2026-12-30T00:00:00Z' }]])(
    'rejects %j', (query) => expect(accepts(listMovementsSchema, query)).toBe(false),
  );
  it.each([[{}], [{ reorderThreshold: -1 }], [{ reorderThreshold: 5, onHand: 9 }]])(
    'low-stock level rejects %j', (body) => expect(accepts(thresholdSchema, body)).toBe(false),
  );
});

describe('warehouse', () => {
  const warehouse = { code: ' del ', name: 'Delhi', addressLine: 'Street 1', city: 'Delhi', state: 'Delhi', pincode: '110020' };
  it('stores the code in uppercase', () => expect(createWarehouseSchema.parse(warehouse).code).toBe('DEL'));
  it.each([[{ code: 'D' }], [{ code: 'DEL-1' }], [{ pincode: '11002' }], [{ pincode: '011002' }], [{ name: ' ' }], [{ isActive: false }]])(
    'rejects %j', (change) => expect(accepts(createWarehouseSchema, { ...warehouse, ...change })).toBe(false),
  );
  it('cannot change its code, and an update needs a field', () => {
    expect(accepts(updateWarehouseSchema, { code: 'NEW' })).toBe(false);
    expect(accepts(updateWarehouseSchema, {})).toBe(false);
    expect(accepts(updateWarehouseSchema, { isActive: false })).toBe(true);
  });
});
