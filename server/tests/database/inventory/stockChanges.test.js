import { afterAll, afterEach, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { codeOf, createInventoryApp } from '../support/inventory.js';

let api;
beforeAll(async () => { api = await createInventoryApp(inject('testDatabase')); });
afterAll(() => api?.stop());
afterEach(() => api.expectLedgerToMatch());

describe('stock count', () => {
  it('starts at version 0, and creates the balance with one ledger entry', async () => {
    const variantId = await api.createVariantId();
    const res = await api.count({ variantId, countedOnHand: 50, countedDamaged: 3, expectedVersion: 0, reason: 'Opening stock' });
    const [entry, ...others] = await api.entriesOf(variantId);
    expect(others).toEqual([]);
    expect(entry).toMatchObject({
      type: 'ADJUSTMENT', onHandDelta: 50, damagedDelta: 3, reservedDelta: 0, reason: 'Opening stock',
      createdById: api.users.INVENTORY_MANAGER.id, warehouseId: api.warehouse.id,
    });
    expect(res.body.data).toEqual({
      stock: {
        id: expect.any(Number), warehouseId: api.warehouse.id, variantId,
        onHand: 50, reserved: 0, damaged: 3, available: 47, stockVersion: entry.id,
      },
      movementId: entry.id, changed: true, alreadyApplied: false,
    });
  });

  it('changes on hand and damaged together and leaves reserved units alone', async () => {
    const { variantId, version } = await api.createStock(50, { countedDamaged: 3 });
    await api.reserve(await api.createOrder([[variantId, 5]]));
    const res = await api.count({ variantId, countedOnHand: 44, countedDamaged: 0, expectedVersion: version });
    expect(res.body.data.stock).toMatchObject({ onHand: 44, reserved: 5, damaged: 0, available: 39 });
    expect((await api.entriesOf(variantId)).at(-1)).toMatchObject({ onHandDelta: -6, damagedDelta: -3, reservedDelta: 0 });
  });

  it('never makes available stock negative', async () => {
    const { variantId, version } = await api.createStock(50);
    await api.reserve(await api.createOrder([[variantId, 5]]));
    for (const counted of [{ countedOnHand: 4 }, { countedOnHand: 7, countedDamaged: 3 }]) {
      const res = await api.count({ variantId, expectedVersion: version, ...counted });
      expect([res.status, codeOf(res)]).toEqual([409, 'INSUFFICIENT_STOCK']);
    }
    expect(await api.stockOf(variantId)).toEqual([50, 5, 0]);
    expect((await api.count({ variantId, countedOnHand: 5, expectedVersion: version })).body.data.stock.available).toBe(0);
  });

  it('without a difference writes nothing', async () => {
    const { variantId, version } = await api.createStock(10);
    const res = await api.count({ variantId, countedOnHand: 10, expectedVersion: version });
    expect(res.body.data).toMatchObject({ changed: false, alreadyApplied: false, movementId: null, stock: { stockVersion: version } });
    expect(await api.entriesOf(variantId)).toHaveLength(1);
  });
});

describe('count of 0 units', () => {
  it('for a variant that never had stock does not keep the product or the warehouse in use', async () => {
    const warehouse = await api.createWarehouse('ZERO');
    const variantId = await api.createVariantId();
    const res = await api.count({ warehouseId: warehouse.id, variantId, countedOnHand: 0, expectedVersion: 0 });
    expect(res.body.data).toMatchObject({ changed: false, stock: { id: null } });
    expect((await api.send('get', `/inventory?variantId=${variantId}`)).body.data.total).toBe(0);
    expect((await api.send('delete', `/warehouses/${warehouse.id}`)).status).toBe(200);
    const { productId } = await api.prisma.productVariant.findUnique({ where: { id: variantId } });
    expect((await api.send('delete', `/products/${productId}`)).status).toBe(200);
  });

  it('keeps the balance of a variant that had stock before', async () => {
    const { variantId, version } = await api.createStock(5);
    const empty = (await api.count({ variantId, countedOnHand: 0, expectedVersion: version })).body.data;
    expect(empty).toMatchObject({ changed: true, stock: { id: expect.any(Number), onHand: 0 } });
    const again = (await api.count({ variantId, countedOnHand: 0, expectedVersion: empty.movementId })).body.data;
    expect(again).toEqual({ ...empty, movementId: null, changed: false });
    expect(await api.stockOf(variantId)).toEqual([0, 0, 0]);
  });
});

describe('damage and write-off', () => {
  it('damage lowers available stock, a write-off does not lower it again', async () => {
    const { variantId, version } = await api.createStock(50, { countedDamaged: 3 });
    const damaged = (await api.damage({ variantId, quantity: 2, expectedVersion: version }, 'WAREHOUSE_STAFF')).body.data.stock;
    expect(damaged).toMatchObject({ onHand: 50, damaged: 5, available: 45 });
    const after = (await api.writeOff({ variantId, quantity: 5, expectedVersion: damaged.stockVersion })).body.data.stock;
    expect(after).toMatchObject({ onHand: 45, damaged: 0, available: 45 });
    expect((await api.entriesOf(variantId)).map((e) => [e.type, e.onHandDelta, e.damagedDelta, e.reason])).toEqual([
      ['ADJUSTMENT', 50, 3, 'Opening stock'], ['DAMAGE', 0, 2, 'Broken'], ['WRITE_OFF', -5, -5, 'Thrown away'],
    ]);
  });

  it('cannot use more units than there are', async () => {
    const { variantId, version } = await api.createStock(3, { countedDamaged: 1 });
    expect(codeOf(await api.damage({ variantId, quantity: 3, expectedVersion: version }))).toBe('INSUFFICIENT_STOCK');
    expect(codeOf(await api.writeOff({ variantId, quantity: 2, expectedVersion: version }))).toBe('INSUFFICIENT_STOCK');
    expect(await api.stockOf(variantId)).toEqual([3, 0, 1]);
  });

  it('of a variant without stock here leaves no trace', async () => {
    const variantId = await api.createVariantId();
    expect(codeOf(await api.damage({ variantId, expectedVersion: 0 }))).toBe('INSUFFICIENT_STOCK');
    expect(await api.stockOf(variantId)).toBeUndefined();
  });
});

describe('refused', () => {
  it('unknown variants and warehouses, and inactive warehouses', async () => {
    const variantId = await api.createVariantId();
    const closed = await api.createWarehouse('SHUT', { isActive: false });
    const count = (values) => api.count({ variantId, countedOnHand: 1, expectedVersion: 0, ...values });
    expect(codeOf(await count({ variantId: 99999 }))).toBe('VARIANT_NOT_FOUND');
    expect(codeOf(await count({ warehouseId: 99999 }))).toBe('WAREHOUSE_NOT_FOUND');
    expect(codeOf(await count({ warehouseId: closed.id }))).toBe('WAREHOUSE_INACTIVE');
  });
});

describe('balance and ledger', () => {
  it.each([
    ['ledger entry', 'BEFORE INSERT ON stock_movements'], ['balance', 'BEFORE UPDATE ON inventory_balances'],
  ])('are saved together: nothing changes if the %s fails', async (_, when) => {
    const { variantId, version } = await api.createStock(10);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await api.db.query(`CREATE OR REPLACE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'refused'; END $$;
      CREATE TRIGGER refuse ${when} FOR EACH ROW EXECUTE FUNCTION refuse()`);
    try {
      expect((await api.damage({ variantId, expectedVersion: version })).status).toBe(500);
      await expect(api.reserve(await api.createOrder([[variantId, 1]]))).rejects.toThrow();
    } finally {
      await api.db.query(`DROP TRIGGER refuse ON ${when.split(' ').at(-1)}`);
      log.mockRestore();
    }
    expect(await api.stockOf(variantId)).toEqual([10, 0, 0]);
    expect(await api.entriesOf(variantId)).toHaveLength(1);
  });
});

describe('stockVersion', () => {
  const damageLine = (variantId) => ({
    lines: [{ warehouseId: api.warehouse.id, variantId }],
    deltasFor: () => ({ damagedDelta: 1 }), movement: { type: 'DAMAGE', reason: 'Broken' },
  });

  it('10 changes at once take turns: higher id, later stock', async () => {
    const { variantId } = await api.createStock(100);
    const results = await Promise.all(Array.from({ length: 10 }, () => api.changeStock(damageLine(variantId))));
    const inOrder = results.map(([result]) => result).sort((a, b) => a.movementId - b.movementId);
    expect(inOrder.map((result) => result.stock.damaged)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(await api.stockOf(variantId)).toEqual([100, 0, 10]);
  });

  it('keeps growing after a rolled back change', async () => {
    const { variantId, version } = await api.createStock(10);
    await expect(api.prisma.$transaction(async (tx) => {
      await api.changeStock(damageLine(variantId), tx);
      throw new Error('stop');
    })).rejects.toThrow('stop');
    const { stock } = (await api.damage({ variantId, expectedVersion: version })).body.data;
    expect(stock.damaged).toBe(1);
    expect(stock.stockVersion).toBeGreaterThan(version + 1); // the lost id is not used again
  });

  it('is always listed together with the stock it belongs to', async () => {
    const { variantId } = await api.createStock(100);
    const seen = [];
    let running = true;
    const reader = async () => {
      while (running) seen.push((await api.send('get', `/inventory?variantId=${variantId}`)).body.data.inventory[0]);
    };
    const readers = [reader(), reader()];
    for (let i = 0; i < 25; i += 1) await api.changeStock(damageLine(variantId));
    running = false;
    await Promise.all(readers);

    const entries = await api.entriesOf(variantId);
    expect(new Set(seen.map((row) => row.stockVersion)).size).toBeGreaterThan(3); // it really changed meanwhile
    for (const { damaged, stockVersion } of seen) {
      expect(damaged).toBe(entries.filter((e) => e.id <= stockVersion).reduce((sum, e) => sum + e.damagedDelta, 0));
    }
  });
});
