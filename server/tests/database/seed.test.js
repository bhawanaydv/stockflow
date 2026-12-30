import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { afterEach, beforeEach, expect, inject, it } from 'vitest';
import { createTestDatabase, ledgerMismatches } from './support/testDatabase.js';

const seededTables = {
  warehouses: 3,
  categories: 4,
  products: 8,
  product_variants: 15,
  suppliers: 2,
  supplier_variants: 17,
  inventory_balances: 34,
  stock_movements: 34,
};
let database;
let db;

// Every test starts with its own empty database.
beforeEach(async () => {
  database = await createTestDatabase(inject('testDatabase'));
  db = await database.connect();
});
afterEach(() => database?.drop());

function runSeed(extraEnv = {}) {
  return promisify(execFile)('node', ['prisma/seed.js'], {
    // Set both, so the seed cannot pick up the real URLs from .env.
    env: { ...process.env, DATABASE_URL: database.url, DIRECT_URL: database.url, ...extraEnv },
  });
}

async function readSeededRows() {
  const result = {};
  for (const table of Object.keys(seededTables)) {
    result[table] = (await db.query(`SELECT * FROM ${table} t ORDER BY t::text`)).rows;
  }
  return result;
}

async function countRows() {
  const rows = await readSeededRows();
  return Object.fromEntries(Object.entries(rows).map(([table, list]) => [table, list.length]));
}

it('creates the documented data, with one ledger entry per balance and no users', async () => {
  await runSeed();
  expect(await countRows()).toEqual(seededTables);
  expect(await ledgerMismatches(db)).toEqual([]);

  const openingEntries = await db.query(
    `SELECT DISTINCT variant_id, warehouse_id FROM stock_movements
     WHERE type = 'ADJUSTMENT' AND reason = 'Opening stock'`,
  );
  expect(openingEntries.rowCount).toBe(34);
  expect((await db.query('SELECT 1 FROM users')).rowCount).toBe(0);
});

it('changes nothing when run again', async () => {
  await runSeed();
  const before = await readSeededRows();
  await runSeed();
  expect(await readSeededRows()).toEqual(before);
});

it('keeps stock and prices that changed after the first run', async () => {
  await runSeed();
  await db.query(`
    UPDATE product_variants SET price = 550 WHERE sku = 'TSH-BLU-M';
    UPDATE inventory_balances SET on_hand = on_hand - 1;
    INSERT INTO stock_movements (variant_id, warehouse_id, type, on_hand_delta, reason)
      SELECT variant_id, warehouse_id, 'ADJUSTMENT', -1, 'Stock count' FROM inventory_balances;`);
  const before = await readSeededRows();
  await runSeed();
  expect(await readSeededRows()).toEqual(before);
  expect(await ledgerMismatches(db)).toEqual([]);
});

it('creates no duplicates when run twice at the same time', async () => {
  await Promise.all([runSeed(), runSeed()]);
  expect(await countRows()).toEqual(seededTables);
  expect(await ledgerMismatches(db)).toEqual([]);
});

it('saves nothing if the ledger insert fails', async () => {
  await db.query(`
    CREATE FUNCTION fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test failure'; END $$;
    CREATE TRIGGER fail BEFORE INSERT ON stock_movements FOR EACH ROW EXECUTE FUNCTION fail();`);
  await expect(runSeed()).rejects.toThrow('test failure');
  expect(Object.values(await countRows()).every((count) => count === 0)).toBe(true);
});

it('refuses to run in production', async () => {
  // An otherwise valid production setup, so that the seed's own check is what stops it.
  const production = { NODE_ENV: 'production', CLIENT_URL: 'https://stockflow.example', TRUST_PROXY_HOPS: '1' };
  await expect(runSeed(production)).rejects.toThrow('Refusing');
  expect((await db.query('SELECT 1 FROM warehouses')).rowCount).toBe(0);
});
