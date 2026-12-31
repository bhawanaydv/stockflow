import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { insertValidRows } from './support/fixtures.js';
import { createTestDatabase } from './support/testDatabase.js';

// These tests commit data, because separate connections must see it.
// They check the database rules and the SQL pattern behind the inventory service. The service
// itself is tested in inventory/.
let database;
let db;
let prisma;
let ids;

beforeAll(async () => {
  database = await createTestDatabase(inject('testDatabase'));
  db = await database.connect();
  prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: database.url }) });
  const rows = await insertValidRows(db);
  ids = [rows.product_variants.id, rows.warehouses.id];
});
afterAll(async () => {
  await prisma?.$disconnect();
  await database?.drop();
});

async function setStock(onHand, reserved, damaged) {
  await db.query('UPDATE inventory_balances SET on_hand = $1, reserved = $2, damaged = $3', [onHand, reserved, damaged]);
}

async function readStock() {
  const { rows } = await db.query(
    'SELECT on_hand, reserved, damaged, on_hand - reserved - damaged AS available FROM inventory_balances',
  );
  return rows[0];
}

async function countMovements() {
  return (await db.query('SELECT 1 FROM stock_movements')).rowCount;
}

// Returns true if the units were reserved, false if there was not enough stock.
async function reserve(client, quantity) {
  const { rowCount } = await client.query(
    `UPDATE inventory_balances SET reserved = reserved + $3
     WHERE variant_id = $1 AND warehouse_id = $2 AND on_hand - reserved - damaged >= $3`,
    [...ids, quantity],
  );
  return rowCount === 1;
}

describe('available stock', () => {
  beforeEach(() => setStock(50, 5, 3));

  it('is on hand - reserved - damaged', async () => {
    expect((await readStock()).available).toBe(42);
  });

  it('can be reserved down to zero but not below', async () => {
    expect(await reserve(db, 43)).toBe(false);
    expect(await reserve(db, 42)).toBe(true);
    expect((await readStock()).available).toBe(0);
    expect(await reserve(db, 1)).toBe(false);
  });

  it('counts damaged units only once', async () => {
    await db.query('UPDATE inventory_balances SET damaged = damaged + 2');
    expect(await readStock()).toMatchObject({ on_hand: 50, available: 40 });
    // Throwing those units away must not reduce available stock a second time.
    await db.query('UPDATE inventory_balances SET on_hand = on_hand - 2, damaged = damaged - 2');
    expect(await readStock()).toMatchObject({ on_hand: 48, available: 40 });
  });
});

describe('concurrent reservation of the last item', () => {
  beforeEach(() => setStock(1, 0, 0));

  it('lets exactly one of 10 buyers succeed', async () => {
    const buyers = await Promise.all(Array.from({ length: 10 }, () => database.connect()));
    const results = await Promise.all(buyers.map((buyer) => reserve(buyer, 1)));
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await readStock()).toMatchObject({ reserved: 1, available: 0 });
  });

  it('makes the second buyer wait, then refuses', async () => {
    const first = await database.connect();
    const second = await database.connect();
    await first.query('BEGIN');
    expect(await reserve(first, 1)).toBe(true);

    let secondFinished = false;
    const secondResult = reserve(second, 1).finally(() => {
      secondFinished = true;
    });
    await expect.poll(async () => {
      const { rowCount } = await db.query('SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted', [second.processID]);
      return rowCount;
    }).toBe(1);
    expect(secondFinished).toBe(false);

    await first.query('COMMIT');
    expect(await secondResult).toBe(false);
  });
});

describe('balance and ledger in one transaction', () => {
  beforeEach(() => setStock(10, 0, 0));

  function adjustStock(change, reason) {
    const [variantId, warehouseId] = ids;
    return prisma.$transaction(async (tx) => {
      await tx.inventoryBalance.update({
        where: { variantId_warehouseId: { variantId, warehouseId } },
        data: { onHand: { increment: change } },
      });
      await tx.stockMovement.create({
        data: { variantId, warehouseId, type: 'ADJUSTMENT', onHandDelta: change, reason },
      });
    });
  }

  it('saves both when both succeed', async () => {
    const before = await countMovements();
    await adjustStock(5, 'Stock count');
    expect((await readStock()).on_hand).toBe(15);
    expect(await countMovements()).toBe(before + 1);
  });

  it('undoes the balance change when the ledger insert fails', async () => {
    const before = await countMovements();
    // An ADJUSTMENT without a reason is rejected by the ledger.
    await expect(adjustStock(5, null)).rejects.toThrow('stock_movements_has_source');
    expect((await readStock()).on_hand).toBe(10);
    expect(await countMovements()).toBe(before);
  });

  it('adds no ledger entry when the balance update fails', async () => {
    const before = await countMovements();
    await expect(adjustStock(-11, 'Stock count')).rejects.toThrow('inventory_balances_');
    expect((await readStock()).on_hand).toBe(10);
    expect(await countMovements()).toBe(before);
  });
});
