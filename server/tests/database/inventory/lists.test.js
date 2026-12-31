import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { codeOf, createInventoryApp } from '../support/inventory.js';

let api;
let mug;
let shirt;
beforeAll(async () => {
  api = await createInventoryApp(inject('testDatabase'));
  const add = async (name, sku, onHand, warehouse) => {
    const variantId = await api.createVariantId({ name, variant: api.variantInput({ sku }) });
    await api.count({ warehouseId: warehouse.id, variantId, countedOnHand: onHand, expectedVersion: 0 });
    return variantId;
  };
  shirt = await add('Shirt', 'TSH-1', 50, api.warehouse);
  mug = await add('100% Mug', 'MUG-1', 9, api.warehouse);
  await api.count({ warehouseId: api.otherWarehouse.id, variantId: mug, countedOnHand: 10, expectedVersion: 0 }, 'ADMIN');
});
afterAll(() => api?.stop());

const get = async (path) => (await api.send('get', path)).body.data;
const found = async (query) => (await get(`/inventory?${query}`)).inventory.map((row) => `${row.variant.sku} ${row.warehouse.code}`);

describe('inventory list', () => {
  it('shows stock per warehouse with its version', async () => {
    const { inventory, ...page } = await get('/inventory');
    expect(page).toEqual({ page: 1, pageSize: 20, total: 3 });
    const [first] = inventory;
    const [entry] = await api.entriesOf(mug);
    // The other warehouse (BOM) comes first.
    expect(first).toEqual({
      id: expect.any(Number), onHand: 10, reserved: 0, damaged: 0, available: 10, reorderThreshold: 10, isLowStock: false,
      stockVersion: (await api.entriesOf(mug))[1].id,
      variant: { id: mug, sku: 'MUG-1', name: 'Blue', isActive: true },
      product: { id: expect.any(Number), name: '100% Mug' },
      warehouse: { id: api.otherWarehouse.id, code: 'BOM', name: 'BOM' },
    });
    expect(inventory[1]).toMatchObject({ stockVersion: entry.id, isLowStock: true });
  });

  it('searches, filters and pages', async () => {
    expect(await found('search=shirt')).toEqual(['TSH-1 DEL']);
    expect(await found('search=mug-1')).toEqual(['MUG-1 BOM', 'MUG-1 DEL']);
    expect(await found('search=%25')).toEqual(['MUG-1 BOM', 'MUG-1 DEL']); // the text "%", not everything
    expect(await found("search=';DROP TABLE users--")).toEqual([]);
    expect(await found(`warehouseId=${api.otherWarehouse.id}`)).toEqual(['MUG-1 BOM']);
    expect(await found(`variantId=${shirt}`)).toEqual(['TSH-1 DEL']);
    expect(await found('lowStock=true')).toEqual(['MUG-1 DEL']); // 9 is low, 10 is not
    expect(await found('lowStock=false')).toEqual(['MUG-1 BOM', 'TSH-1 DEL']);
    expect(await found('page=2&pageSize=2')).toEqual(['TSH-1 DEL']);
    expect((await get('/inventory?page=9')).total).toBe(3);
  });
});

describe('stock history', () => {
  it('shows newest first, with who, what and why', async () => {
    const { movements, total } = await get(`/stock-movements?variantId=${mug}`);
    expect(total).toBe(2);
    expect(movements[0]).toMatchObject({
      type: 'ADJUSTMENT', onHandDelta: 10, reason: 'Stock count', orderId: null,
      variant: { sku: 'MUG-1', product: { name: '100% Mug' } }, warehouse: { code: 'BOM' },
      createdBy: { id: api.users.ADMIN.id, name: api.users.ADMIN.name },
    });
  });

  it('filters by warehouse, type and time', async () => {
    const totalOf = async (query) => (await get(`/stock-movements?${query}`)).total;
    expect(await totalOf(`warehouseId=${api.warehouse.id}`)).toBe(2);
    expect(await totalOf('type=DAMAGE')).toBe(0);
    const { createdAt } = (await api.entriesOf(mug))[1]; // the newest of all
    const at = encodeURIComponent(createdAt.toISOString());
    expect(await totalOf(`from=${at}`)).toBe(1); // included
    expect(await totalOf(`to=${at}`)).toBe(2); // not included
  });
});

describe('low-stock level', () => {
  beforeEach(() => api.prisma.auditLog.deleteMany());
  it('changes with an audit entry and without a ledger entry', async () => {
    const [row] = (await get(`/inventory?variantId=${shirt}`)).inventory;
    const set = (id, reorderThreshold) => api.send('patch', `/inventory/${id}`, { reorderThreshold }, 'INVENTORY_MANAGER');
    expect((await set(row.id, 51)).body.data.inventory).toEqual({ id: row.id, reorderThreshold: 51 });
    expect(await found('lowStock=true')).toContain('TSH-1 DEL');
    await set(row.id, 51);
    expect((await api.auditLogs()).map((l) => [l.userId, l.action, l.entityId, l.oldData, l.newData])).toEqual([[
      api.users.INVENTORY_MANAGER.id, 'REORDER_THRESHOLD_CHANGED', row.id,
      { reorderThreshold: 10 }, { reorderThreshold: 51, changedFields: ['reorderThreshold'] },
    ]]);
    expect(await api.entriesOf(shirt)).toHaveLength(1);
    expect(codeOf(await set(99999, 5))).toBe('INVENTORY_NOT_FOUND');
  });

  it('stays the same if the audit entry cannot be saved', async () => {
    const read = async () => (await get(`/inventory?variantId=${shirt}`)).inventory[0];
    const before = await read();
    const res = await api.whileRefusing('BEFORE INSERT ON audit_logs', () =>
      api.send('patch', `/inventory/${before.id}`, { reorderThreshold: before.reorderThreshold + 7 }));
    expect(res.status).toBe(500);
    expect(await read()).toEqual(before);
    expect(await api.auditLogs()).toEqual([]);
  });
});

// Last, because it damages the data on purpose.
describe('mismatches', () => {
  const mismatches = async () => (await get('/inventory/mismatches')).mismatches;
  it('is empty, also with reservations', async () => {
    await api.reserve(await api.createOrder([[shirt, 5]]));
    expect(await mismatches()).toEqual([]);
  });
  it('finds a changed balance, a missing balance and a changed reservation', async () => {
    await api.db.query('UPDATE inventory_balances SET on_hand = on_hand + 1 WHERE variant_id = $1 AND warehouse_id = $2', [mug, api.warehouse.id]);
    await api.db.query('DELETE FROM inventory_balances WHERE variant_id = $1 AND warehouse_id = $2', [mug, api.otherWarehouse.id]);
    await api.db.query('UPDATE stock_reservations SET quantity = 4');
    const none = { reserved: 0, damaged: 0 };
    expect(await mismatches()).toEqual([
      { variantId: shirt, warehouseId: api.warehouse.id, balance: { onHand: 50, reserved: 5, damaged: 0 }, ledger: { onHand: 50, reserved: 5, damaged: 0 }, activeReservations: 4 },
      { variantId: mug, warehouseId: api.warehouse.id, balance: { onHand: 10, ...none }, ledger: { onHand: 9, ...none }, activeReservations: 0 },
      { variantId: mug, warehouseId: api.otherWarehouse.id, balance: { onHand: 0, ...none }, ledger: { onHand: 10, ...none }, activeReservations: 0 },
    ]);
  });
});
