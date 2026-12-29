import { afterAll, afterEach, beforeAll, beforeEach, expect, inject, it } from 'vitest';
import { insertValidRows } from './support/fixtures.js';
import { createTestDatabase, insert, updateAll, violatedRule } from './support/testDatabase.js';

const MISSING_ID = 999_999;
let database;
let db;
let rows;

beforeAll(async () => {
  database = await createTestDatabase(inject('testDatabase'));
  db = await database.connect();
});
afterAll(() => database?.drop());
beforeEach(async () => {
  await db.query('BEGIN');
  rows = await insertValidRows(db);
});
afterEach(() => db.query('ROLLBACK'));

async function foreignKeys() {
  const { rows: found } = await db.query(
    `SELECT c.conname AS name, c.conrelid::regclass::text AS table, a.attname AS column,
            c.confdeltype = 'c' AS cascades
     FROM pg_constraint c
     JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
     WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace`,
  );
  return found;
}

it('rejects a missing parent on every foreign key', async () => {
  const keys = await foreignKeys();
  expect(keys).toHaveLength(51);

  for (const { name, table, column } of keys) {
    const pointToMissingRow =
      table === 'stock_movements'
        ? // The ledger cannot be updated, so insert a new row instead.
          () =>
            insert(db, table, {
              variant_id: rows.product_variants.id, warehouse_id: rows.warehouses.id,
              type: 'ADJUSTMENT', on_hand_delta: 1, reason: 'test', [column]: MISSING_ID,
            })
        : () => updateAll(db, table, { [column]: MISSING_ID });
    expect(await violatedRule(db, pointToMissingRow), `${table}.${column}`).toBe(name);
  }
});

it('cascades deletes only where child rows have no value on their own', async () => {
  const cascading = (await foreignKeys()).filter((key) => key.cascades);
  expect(cascading.map((key) => `${key.table}.${key.column}`).sort()).toEqual([
    'addresses.user_id',
    'cart_items.cart_id',
    'cart_items.variant_id',
    'carts.user_id',
    'product_images.product_id',
    'purchase_order_items.purchase_order_id',
    'stock_transfer_items.transfer_id',
    'supplier_variants.supplier_id',
    'supplier_variants.variant_id',
  ]);
});

it.each(['warehouses', 'categories', 'products', 'product_variants', 'suppliers', 'users', 'orders', 'payments', 'goods_receipts'])(
  'does not delete %s that are in use',
  async (table) => {
    expect(await violatedRule(db, () => db.query(`DELETE FROM ${table}`))).toMatch(/_fkey$/);
  },
);

it('deletes cart items together with their cart', async () => {
  await db.query('DELETE FROM carts');
  expect((await db.query('SELECT 1 FROM cart_items')).rowCount).toBe(0);
});
