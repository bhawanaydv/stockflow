import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { insertValidRows } from './support/fixtures.js';
import { createTestDatabase, insert, violatedRule } from './support/testDatabase.js';

const DELTAS_RULE = 'stock_movements_deltas_match_type';
const HAS_SOURCE_RULE = 'stock_movements_has_source';
const SINGLE_SOURCE_RULE = 'stock_movements_single_source';

// deltas are [onHand, reserved, damaged].
// source is the required document; null means optional, but a reason is required.
const movementTypes = [
  { type: 'GRN_RECEIPT', source: 'goods_receipt_id', valid: [55, 0, 0], invalid: [-1, 0, 0] },
  { type: 'RESERVE', source: 'order_id', valid: [0, 2, 0], invalid: [0, -2, 0] },
  { type: 'RELEASE', source: 'order_id', valid: [0, -2, 0], invalid: [0, 2, 0] },
  { type: 'DISPATCH', source: 'order_id', valid: [-2, -2, 0], invalid: [-2, -1, 0] },
  { type: 'TRANSFER_OUT', source: 'transfer_id', valid: [-10, 0, 0], invalid: [10, 0, 0] },
  { type: 'TRANSFER_IN', source: 'transfer_id', valid: [10, 0, 1], invalid: [10, 0, 11] },
  { type: 'RETURN_IN', source: 'return_id', valid: [1, 0, 1], invalid: [1, 0, 2] },
  { type: 'DAMAGE', source: null, valid: [0, 0, 3], invalid: [0, 0, -3] },
  { type: 'WRITE_OFF', source: null, valid: [-3, 0, -3], invalid: [-3, 0, 0] },
  { type: 'ADJUSTMENT', source: null, valid: [-1, 0, -1], invalid: [0, 0, 0] },
];

let database;
let db;
let rows;
let documents;

beforeAll(async () => {
  database = await createTestDatabase(inject('testDatabase'));
  db = await database.connect();
});
afterAll(() => database?.drop());
beforeEach(async () => {
  await db.query('BEGIN');
  rows = await insertValidRows(db);
  documents = {
    goods_receipt_id: rows.goods_receipts.id,
    order_id: rows.orders.id,
    transfer_id: rows.stock_transfers.id,
    return_id: rows.returns.id,
  };
});
afterEach(() => db.query('ROLLBACK'));

function addMovement(type, [on_hand_delta, reserved_delta, damaged_delta], sources, reason = null) {
  const references = Object.fromEntries(sources.map((column) => [column, documents[column]]));
  return insert(db, 'stock_movements', {
    variant_id: rows.product_variants.id, warehouse_id: rows.warehouses.id,
    type, on_hand_delta, reserved_delta, damaged_delta, reason, ...references,
  });
}

// All 16 ways to choose from the 4 document columns, including none.
function documentCombinations() {
  const columns = Object.keys(documents);
  return Array.from({ length: 2 ** columns.length }, (_, bits) => columns.filter((_, i) => bits & (1 << i)));
}

describe.each(movementTypes)('$type', ({ type, source, valid, invalid }) => {
  const reason = source ? null : 'Stock count';
  const sources = source ? [source] : [];

  it('accepts valid quantities and rejects invalid ones', async () => {
    expect(await violatedRule(db, () => addMovement(type, valid, sources, reason))).toBeNull();
    expect(await violatedRule(db, () => addMovement(type, invalid, sources, reason))).toBe(DELTAS_RULE);
  });

  it('accepts only the right source document, out of all 16 combinations', async () => {
    for (const combination of documentCombinations()) {
      const isValid = source
        ? combination.length === 1 && combination[0] === source
        : combination.length <= 1;
      const violated = await violatedRule(db, () => addMovement(type, valid, combination, reason));
      const label = `sources: ${combination.join(' + ') || 'none'}`;

      if (isValid) expect(violated, label).toBeNull();
      else expect([HAS_SOURCE_RULE, SINGLE_SOURCE_RULE], label).toContain(violated);
    }
  });
});

describe('source rules', () => {
  it('rejects a second document even when the required one is present', async () => {
    const attempts = [
      ['GRN_RECEIPT', [1, 0, 0], ['goods_receipt_id', 'order_id']],
      ['RESERVE', [0, 1, 0], ['order_id', 'return_id']],
      ['ADJUSTMENT', [1, 0, 0], ['goods_receipt_id', 'order_id', 'transfer_id'], 'Correction'],
    ];
    for (const attempt of attempts) {
      expect(await violatedRule(db, () => addMovement(...attempt)), attempt[0]).toBe(SINGLE_SOURCE_RULE);
    }
  });

  it.each(['DAMAGE', 'WRITE_OFF', 'ADJUSTMENT'])('%s needs a non-blank reason', async (type) => {
    const { valid } = movementTypes.find((movement) => movement.type === type);
    for (const reason of [null, '', '   ']) {
      expect(await violatedRule(db, () => addMovement(type, valid, [], reason))).toBe(HAS_SOURCE_RULE);
    }
  });
});

describe('append-only ledger', () => {
  it('blocks UPDATE and DELETE', async () => {
    const update = () => db.query('UPDATE stock_movements SET on_hand_delta = 1');
    const remove = () => db.query('DELETE FROM stock_movements');
    expect(await violatedRule(db, update)).toMatch(/append-only/);
    expect(await violatedRule(db, remove)).toMatch(/append-only/);
  });

  it('allows a correction as a new ADJUSTMENT', async () => {
    await addMovement('ADJUSTMENT', [-5, 0, 0], [], 'GRN was counted 5 too high');
    const { rows: [total] } = await db.query('SELECT sum(on_hand_delta)::int AS on_hand FROM stock_movements');
    expect(total.on_hand).toBe(50);
  });
});
