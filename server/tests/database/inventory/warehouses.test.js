import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { codeOf, createInventoryApp } from '../support/inventory.js';

let api;
beforeAll(async () => { api = await createInventoryApp(inject('testDatabase')); });
afterAll(() => api?.stop());
beforeEach(() => api.prisma.auditLog.deleteMany());

let next = 1;
const input = (values) => ({
  code: `W${next++}`, name: 'Secret name', addressLine: 'Secret street', city: 'Pune', state: 'Maharashtra', pincode: '411001', ...values,
});
const create = async (values) => (await api.send('post', '/warehouses', input(values))).body.data.warehouse;
const patch = (warehouse, body) => api.send('patch', `/warehouses/${warehouse.id}`, body);
const remove = (warehouse) => api.send('delete', `/warehouses/${warehouse.id}`);

describe('create, change, list', () => {
  it('works, and logs no names or addresses', async () => {
    const warehouse = await create({ code: 'pnq' });
    expect(warehouse).toMatchObject({ code: 'PNQ', isActive: true });
    expect((await patch(warehouse, { name: 'Secret two', isActive: false })).body.data.warehouse).toMatchObject({ name: 'Secret two', isActive: false });
    const { warehouses } = (await api.send('get', '/warehouses', undefined, 'INVENTORY_MANAGER')).body.data;
    expect(warehouses.map((w) => w.code)).toEqual(['BOM', 'DEL', 'PNQ']);
    const logs = await api.auditLogs();
    expect(logs.map(({ userId, action, entityId, oldData, newData }) => [userId, action, entityId, oldData, newData])).toEqual([
      [api.users.ADMIN.id, 'WAREHOUSE_CREATED', warehouse.id, null, { isActive: true }],
      [api.users.ADMIN.id, 'WAREHOUSE_UPDATED', warehouse.id, { isActive: true }, { changedFields: ['name', 'isActive'], isActive: false }],
    ]);
    expect(JSON.stringify(logs)).not.toMatch(/secret|pnq/i);
  });

  it('refuses a used code, a new code and unknown ids; no change means no audit entry', async () => {
    const res = await api.send('post', '/warehouses', input({ code: 'del' }));
    expect([res.status, codeOf(res)]).toEqual([409, 'WAREHOUSE_TAKEN']);
    expect((await patch(api.warehouse, { code: 'NEW' })).status).toBe(400);
    expect((await patch({ id: 99999 }, { name: 'X' })).status).toBe(404);
    expect((await remove({ id: 99999 })).status).toBe(404);
    expect((await patch(api.warehouse, { isActive: true })).status).toBe(200);
    expect(await api.auditLogs()).toEqual([]);
  });

  it('saves nothing if the audit entry cannot be saved', async () => {
    const warehouse = await create();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await api.db.query(`CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'refused'; END $$;
      CREATE TRIGGER refuse BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION refuse()`);
    try {
      expect((await api.send('post', '/warehouses', input({ code: 'NOPE' }))).status).toBe(500);
      expect((await patch(warehouse, { isActive: false })).status).toBe(500);
      expect((await remove(warehouse)).status).toBe(500);
    } finally {
      await api.db.query('DROP TRIGGER refuse ON audit_logs');
      log.mockRestore();
    }
    expect(await api.prisma.warehouse.findUnique({ where: { code: 'NOPE' } })).toBeNull();
    expect((await api.prisma.warehouse.findUnique({ where: { id: warehouse.id } })).isActive).toBe(true);
  });
});

// [words in the message, how to use a warehouse, how to finish that use, or null if it cannot be]
const supplier = () => api.prisma.supplier.create({ data: { name: 'S' } });
const purchaseOrder = async (warehouseId, status) => api.prisma.purchaseOrder.create({
  data: { poNumber: `PO-${warehouseId}`, supplierId: (await supplier()).id, warehouseId, status, createdById: api.users.ADMIN.id },
});
const transfer = (sourceWarehouseId, destinationWarehouseId, status) => api.prisma.stockTransfer.create({
  data: { transferNumber: `T-${sourceWarehouseId}-${destinationWarehouseId}`, sourceWarehouseId, destinationWarehouseId, status, createdById: api.users.ADMIN.id },
});
const finish = (model, status) => (row) => api.prisma[model].update({ where: { id: row.id }, data: { status } });
const uses = {
  stock: [
    async ({ id }) => ({ id, ...(await api.createStock(1, { warehouseId: id })) }),
    ({ id, variantId, version }) => api.count({ warehouseId: id, variantId, countedOnHand: 0, expectedVersion: version }),
  ],
  'active staff': [
    ({ id }) => api.createUser({ role: 'WAREHOUSE_STAFF', warehouseId: id }),
    (user) => api.prisma.user.update({ where: { id: user.id }, data: { isActive: false } }),
  ],
  'open purchase orders': [({ id }) => purchaseOrder(id, 'PARTIALLY_RECEIVED'), finish('purchaseOrder', 'RECEIVED')],
  'open transfers': [({ id }) => transfer(api.warehouse.id, id, 'IN_TRANSIT'), finish('stockTransfer', 'RECEIVED')],
  'open customer orders': [({ id }) => api.createOrder([], { warehouseId: id, status: 'DISPATCHED' }), finish('order', 'DELIVERED')],
  'open returns': [
    async ({ id }) => {
      const order = await api.createOrder([], { warehouseId: id, status: 'DELIVERED' });
      return api.prisma.return.create({ data: { returnNumber: `R-${id}`, orderId: order.id, reason: 'x' } });
    },
    finish('return', 'COMPLETED'),
  ],
};

describe.each(Object.entries(uses))('a warehouse with %s', (words, [use, stopUsing]) => {
  it('cannot be deactivated until that is finished, and never deleted', async () => {
    const warehouse = await create();
    const row = await use(warehouse);
    const refused = await patch(warehouse, { isActive: false });
    expect([refused.status, codeOf(refused)]).toEqual([409, 'WAREHOUSE_IN_USE']);
    expect(refused.body.error.message).toContain(words);
    expect((await patch(warehouse, { name: 'Still works' })).status).toBe(200);

    await stopUsing(row);
    expect((await patch(warehouse, { isActive: false })).status).toBe(200);
    expect(codeOf(await remove(warehouse))).toBe('WAREHOUSE_IN_USE');
  });
});

it('a transfer out also keeps a warehouse open', async () => {
  const warehouse = await create();
  await transfer(warehouse.id, api.warehouse.id, 'DRAFT');
  expect((await patch(warehouse, { isActive: false })).body.error.message).toContain('open transfers');
});

it('a warehouse that was never used can be deleted', async () => {
  const warehouse = await create();
  expect((await remove(warehouse)).body).toEqual({ success: true, data: null });
  expect(await api.prisma.warehouse.findUnique({ where: { id: warehouse.id } })).toBeNull();
  expect((await api.auditLogs()).at(-1)).toMatchObject({ action: 'WAREHOUSE_DELETED', oldData: { isActive: true }, newData: null });
});
