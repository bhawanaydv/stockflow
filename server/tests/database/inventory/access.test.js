import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { codeOf, createInventoryApp } from '../support/inventory.js';

let api;
let here;
let elsewhere;
beforeAll(async () => {
  api = await createInventoryApp(inject('testDatabase'));
  here = await api.createStock(20);
  elsewhere = await api.createStock(20, { warehouseId: api.otherWarehouse.id });
  await api.prisma.productVariant.updateMany({ data: { averageCost: '123.4567' } });
});
afterAll(() => api?.stop());

const ALL = ['ADMIN', 'INVENTORY_MANAGER', 'WAREHOUSE_STAFF'];
const MANAGERS = ['ADMIN', 'INVENTORY_MANAGER'];
const ADMIN = ['ADMIN'];
// No body or an unknown id on purpose: 200, 400 or 404 means "allowed in".
const endpoints = [
  ['get', '/warehouses', MANAGERS], ['post', '/warehouses', ADMIN],
  ['patch', '/warehouses/999', ADMIN], ['delete', '/warehouses/999', ADMIN],
  ['get', '/inventory', ALL], ['get', '/stock-movements', ALL], ['get', '/inventory/mismatches', ADMIN],
  ['post', '/inventory/damage', ALL], ['post', '/inventory/counts', MANAGERS], ['post', '/inventory/write-offs', MANAGERS],
  ['patch', '/inventory/999', MANAGERS],
];

describe('roles', () => {
  it.each(endpoints)('%s %s', async (method, path, allowed) => {
    expect((await api.send(method, path, undefined, null)).status).toBe(401);
    for (const role of [...ALL, 'CUSTOMER']) {
      const { status } = await api.send(method, path, undefined, role);
      if (allowed.includes(role)) expect([200, 400, 404], role).toContain(status);
      else expect(status, role).toBe(403);
    }
  });
});

describe('warehouse staff', () => {
  const read = async (path) => (await api.send('get', path, undefined, 'WAREHOUSE_STAFF')).body.data;

  it('see only their own warehouse, whatever they ask for', async () => {
    for (const query of ['', `?warehouseId=${api.warehouse.id}`]) {
      const { inventory } = await read(`/inventory${query}`);
      expect(inventory.map((row) => row.variant.id)).toEqual([here.variantId]);
      const { movements } = await read(`/stock-movements${query}`);
      expect(movements.map((row) => row.variant.id)).toEqual([here.variantId]);
    }
    for (const query of [`warehouseId=${api.otherWarehouse.id}`, `variantId=${elsewhere.variantId}`]) {
      expect(await read(`/inventory?${query}`)).toMatchObject({ inventory: [], total: 0 });
      expect(await read(`/stock-movements?${query}`)).toMatchObject({ movements: [], total: 0 });
    }
  });

  it('cannot send a warehouse with a damage report, not even their own', async () => {
    for (const warehouseId of [api.otherWarehouse.id, api.warehouse.id]) {
      const res = await api.damage({ variantId: elsewhere.variantId, expectedVersion: elsewhere.version, warehouseId }, 'WAREHOUSE_STAFF');
      expect(res.status).toBe(400);
    }
    // Without it the report is about their own warehouse, where this variant has no stock.
    const res = await api.damage({ variantId: elsewhere.variantId, expectedVersion: elsewhere.version }, 'WAREHOUSE_STAFF');
    expect(codeOf(res)).toBe('STOCK_CHANGED');
    expect(await api.stockOf(elsewhere.variantId, api.otherWarehouse.id)).toEqual([20, 0, 0]);
    expect(await api.stockOf(elsewhere.variantId)).toBeUndefined();
  });

  it('work in their new warehouse from the next request on', async () => {
    const where = { id: api.users.WAREHOUSE_STAFF.id };
    await api.prisma.user.update({ where, data: { warehouseId: api.otherWarehouse.id } });
    try {
      expect((await read('/inventory')).inventory.map((row) => row.variant.id)).toEqual([elsewhere.variantId]);
      const res = await api.damage({ variantId: elsewhere.variantId, expectedVersion: elsewhere.version }, 'WAREHOUSE_STAFF');
      expect(res.body.data.stock).toMatchObject({ warehouseId: api.otherWarehouse.id, damaged: 1 });
    } finally {
      await api.prisma.user.update({ where, data: { warehouseId: api.warehouse.id } });
    }
  });
});

it('no answer contains the average cost', async () => {
  const answers = [
    await api.send('get', '/inventory'), await api.send('get', '/stock-movements'),
    await api.damage({ variantId: here.variantId, expectedVersion: here.version }, 'ADMIN'),
  ];
  for (const res of answers) {
    expect(res.status).toBe(200);
    expect(res.text).not.toMatch(/cost|123\.4567|password|hash/i);
  }
});
