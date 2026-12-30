import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createTestApp } from '../support/testApp.js';

// No endpoint returns warehouse data yet, so this runs the filter in real queries.
let api;
let warehouseScope;
let delhi;
let mumbai;
let mumbaiBalance;

beforeAll(async () => {
  api = await createTestApp(inject('testDatabase'));
  ({ warehouseScope } = await import('../../../src/utils/warehouseScope.js'));
  delhi = await api.createWarehouse('DEL');
  mumbai = await api.createWarehouse('BOM');
  const { variants: [variant] } = await api.prisma.product.create({
    data: {
      name: 'P', slug: 'p', description: 'd',
      category: { create: { name: 'C', slug: 'c' } },
      variants: { create: { sku: 'SKU', name: 'V', price: 1 } },
    },
    include: { variants: true },
  });
  const addStock = (warehouse) =>
    api.prisma.inventoryBalance.create({ data: { variantId: variant.id, warehouseId: warehouse.id, onHand: 10 } });
  await addStock(delhi);
  mumbaiBalance = await addStock(mumbai);
});
afterAll(() => api?.stop());

const delhiStaff = () => ({ role: 'WAREHOUSE_STAFF', warehouseId: delhi.id });
const find = (user, filters = {}) =>
  api.prisma.inventoryBalance.findMany({ where: { AND: [filters, warehouseScope(user)] } });

describe('warehouse staff', () => {
  it('see only their own warehouse', async () => {
    expect((await find(delhiStaff())).map((b) => b.warehouseId)).toEqual([delhi.id]);
  });

  it('get nothing when they ask for another warehouse', async () => {
    expect(await find(delhiStaff(), { warehouseId: mumbai.id })).toEqual([]);
    expect(await find(delhiStaff(), { OR: [{ warehouseId: mumbai.id }] })).toEqual([]);
    expect(await find(delhiStaff(), { id: mumbaiBalance.id })).toEqual([]);
  });

  it('cannot update another warehouse', async () => {
    const { count } = await api.prisma.inventoryBalance.updateMany({
      where: { AND: [{ id: mumbaiBalance.id }, warehouseScope(delhiStaff())] },
      data: { reorderThreshold: 99 },
    });
    expect(count).toBe(0);
  });
});

it.each(['ADMIN', 'INVENTORY_MANAGER'])('%s sees every warehouse and may filter', async (role) => {
  expect(await find({ role, warehouseId: null })).toHaveLength(2);
  expect(await find({ role, warehouseId: null }, { warehouseId: mumbai.id })).toHaveLength(1);
});

it.each([
  ['staff without a warehouse', { role: 'WAREHOUSE_STAFF', warehouseId: null }],
  ['staff with an undefined warehouse', { role: 'WAREHOUSE_STAFF' }],
  ['customers', { role: 'CUSTOMER', warehouseId: null }],
  ['unknown roles', { role: 'SOMETHING_NEW', warehouseId: 1 }],
])('refuses %s', (_name, user) => {
  expect(() => warehouseScope(user)).toThrow('do not have access');
});
