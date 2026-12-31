import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// The database cannot notice a balance that is changed without a ledger entry, or without the
// lock that stockVersion depends on. So only one file may write to these tables.
//
// This finds mistakes by searching the source text. It is not a security boundary: SQL that
// is put together from pieces, for example, is not recognised. All known gaps are listed in
// docs/architecture/inventory.md.
const RULES = [
  { file: 'stockChange.js', models: 'inventoryBalance|stockMovement', relations: 'inventoryBalances|stockMovements', tables: 'inventory_balances|stock_movements' },
  { file: 'reservations.js', models: 'stockReservation', relations: 'reservations', tables: 'stock_reservations' },
];
const READ = 'aggregate|count|findFirst|findFirstOrThrow|findMany|findUnique|findUniqueOrThrow|groupBy';
const WRITE = 'create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany';
const CLIENT = 'tx|prisma|client|db';

function writes({ models, relations, tables }, code) {
  const notRead = `(?!\\s*\\??\\.\\s*(${READ})\\b)`;
  const table = `(ONLY\\s+)?("?\\w+"?\\s*\\.\\s*)?"?(${tables})\\b`;
  return [
    // tx.model, tx?.model and tx['model'], unless a read method follows. This includes
    // aliases, because after "const b = tx.model" the write itself no longer names the table.
    `\\.\\s*(${models})\\b${notRead}`,
    `\\[\\s*['"\`](${models})['"\`]\\s*\\]${notRead}`,
    // const { model } = tx, and ({ model }) => ...
    `\\{[^{}]*\\b(${models})\\b[^{}]*\\}\\s*\\)?\\s*=`,
    // tx[model]: the table is not known here, so anything but a read is refused.
    `\\b(${CLIENT})\\s*(\\?\\.)?\\s*\\[[^\\]]+\\]${notRead}`,
    `\\[[^\\]]+\\]\\s*\\??\\.\\s*(${WRITE})\\s*\\(`,
    // Nested writes through another table
    `\\b(${relations})\\s*:\\s*\\{\\s*(${WRITE}|connect|connectOrCreate|set)\\b`,
    // SQL
    `\\b(INSERT\\s+INTO|UPDATE|DELETE\\s+FROM|MERGE\\s+INTO|COPY)\\s+${table}`,
    `\\bTRUNCATE\\b[^;\`]*\\b(${tables})\\b`,
  ].some((pattern) => new RegExp(pattern, 'i').test(code));
}

const sources = ['src', 'scripts'].flatMap((folder) => fs.readdirSync(folder, { recursive: true })
  .filter((file) => file.endsWith('.js'))
  .map((file) => ({ file: path.basename(file), code: fs.readFileSync(path.join(folder, file), 'utf8') })));

describe.each(RULES)('$file', (rule) => {
  it(`is the only file that writes ${rule.tables}`, () => {
    expect(sources.filter(({ code }) => writes(rule, code)).map(({ file }) => file)).toEqual([rule.file]);
  });
});

describe('recognised as a write', () => {
  it.each([
    'tx.inventoryBalance.update({})',
    'prisma.stockMovement\n  .create({})',
    // optional chaining
    'tx.inventoryBalance?.update({})',
    'tx?.inventoryBalance.update({})',
    // aliases
    'const b = tx.inventoryBalance; b.update({})',
    'save(tx.stockMovement);',
    'const { inventoryBalance } = tx;',
    'const { product, stockMovement: ledger } = tx;',
    'const save = ({ inventoryBalance }) => inventoryBalance.update({});',
    // table name in brackets
    'tx[model].update({})',
    'tx[model]?.deleteMany()',
    'const table = tx[model];',
    'transaction[model].create({})',
    "tx['inventoryBalance'].update({})",
    'tx.inventoryBalance["update"]({})',
    // nested
    'data: { inventoryBalances: { create: {} } }',
    // SQL
    'UPDATE inventory_balances SET',
    'UPDATE ONLY inventory_balances SET',
    'UPDATE public.inventory_balances SET',
    'update only "public"."inventory_balances" set',
    'insert into "stock_movements" (id)',
    'DELETE FROM stock_movements',
    'MERGE INTO inventory_balances b USING',
    'TRUNCATE stock_movements',
    'TRUNCATE TABLE stock_movements',
    'TRUNCATE TABLE orders, stock_movements CASCADE',
    'COPY stock_movements FROM STDIN',
  ])('%j', (code) => expect(writes(RULES[0], code)).toBe(true));
});

describe('not a write', () => {
  it.each([
    'tx.inventoryBalance.findMany({})',
    'tx.stockMovement\n  ?.aggregate({})',
    'tx[model].findMany({})',
    'where: { inventoryBalances: { some: {} } }',
    'SELECT id FROM inventory_balances b FOR UPDATE OF b',
    'tx.product.update({})',
    'UPDATE products SET name',
  ])('%j', (code) => expect(writes(RULES[0], code)).toBe(false));
});
