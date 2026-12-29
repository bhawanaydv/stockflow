import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { insertValidRows } from './support/fixtures.js';
import { createTestDatabase, insert, updateAll, violatedRule } from './support/testDatabase.js';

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

// [constraint, what is wrong, table, change that breaks the rule]
const checkCases = [
  ['users_email_lowercase', 'uppercase email', 'users', { email: 'User@example.com' }],
  ['users_staff_has_warehouse', 'staff without a warehouse', 'users', { role: 'WAREHOUSE_STAFF' }],
  ['product_variants_sku_uppercase', 'lowercase SKU', 'product_variants', { sku: 'sku-1' }],
  ['product_variants_amounts_valid', 'negative price', 'product_variants', { price: -1 }],
  ['product_variants_amounts_valid', 'negative average cost', 'product_variants', { average_cost: -1 }],

  ['inventory_balances_not_negative', 'negative on hand', 'inventory_balances', { on_hand: -1, reserved: -1, damaged: 0 }],
  ['inventory_balances_not_negative', 'negative reserved', 'inventory_balances', { reserved: -1 }],
  ['inventory_balances_not_negative', 'negative damaged', 'inventory_balances', { damaged: -1 }],
  ['inventory_balances_not_negative', 'negative threshold', 'inventory_balances', { reorder_threshold: -1 }],
  ['inventory_balances_available_not_negative', 'more reserved than sellable', 'inventory_balances', { reserved: 48 }],

  ['stock_transfers_different_warehouses', 'transfer to the same warehouse', 'stock_transfers', () => ({ destination_warehouse_id: rows.warehouses.id })],
  ['stock_transfers_dispatch_before_receipt', 'received but never dispatched', 'stock_transfers', { received_at: new Date() }],
  ['stock_transfers_dispatch_before_receipt', 'received before dispatch', 'stock_transfers', { dispatched_at: '2026-01-02', received_at: '2026-01-01' }],
  ['stock_transfer_items_dispatched_valid', 'nothing requested', 'stock_transfer_items', { quantity_requested: 0 }],
  ['stock_transfer_items_dispatched_valid', 'dispatched more than requested', 'stock_transfer_items', { quantity_dispatched: 11 }],
  ['stock_transfer_items_received_valid', 'counted before dispatch', 'stock_transfer_items', { quantity_received: 5, quantity_damaged: 0, discrepancy_reason: 'x' }],
  ['stock_transfer_items_received_valid', 'more arrived than dispatched', 'stock_transfer_items', { quantity_dispatched: 8, quantity_received: 8, quantity_damaged: 1 }],
  ['stock_transfer_items_received_valid', 'damaged units not counted', 'stock_transfer_items', { quantity_dispatched: 8, quantity_received: 8 }],
  ['stock_transfer_items_discrepancy_explained', 'shortage without a reason', 'stock_transfer_items', { quantity_dispatched: 8, quantity_received: 6, quantity_damaged: 1 }],

  ['supplier_variants_cost_valid', 'negative supplier cost', 'supplier_variants', { unit_cost: -1 }],
  ['purchase_order_items_valid', 'nothing ordered', 'purchase_order_items', { quantity_ordered: 0 }],
  ['purchase_order_items_valid', 'negative cost', 'purchase_order_items', { unit_cost: -1 }],
  ['goods_receipt_items_valid', 'negative accepted quantity', 'goods_receipt_items', { accepted_qty: -1 }],
  ['goods_receipt_items_valid', 'nothing received', 'goods_receipt_items', { accepted_qty: 0, damaged_qty: 0, rejected_qty: 0 }],

  ['cart_items_quantity_positive', 'zero quantity', 'cart_items', { quantity: 0 }],
  ['orders_amounts_valid', 'total does not add up', 'orders', { total: 1000 }],
  ['orders_amounts_valid', 'negative shipping fee', 'orders', { shipping_fee: -50, total: 950 }],
  ['order_items_valid', 'zero quantity', 'order_items', { quantity: 0 }],
  ['order_items_valid', 'negative price', 'order_items', { unit_price: -1 }],
  ['stock_reservations_quantity_positive', 'zero quantity', 'stock_reservations', { quantity: 0 }],

  ['payments_amount_positive', 'zero amount', 'payments', { amount: 0 }],
  ['refunds_amount_positive', 'zero amount', 'refunds', { amount: 0 }],
  ['return_items_quantity_positive', 'zero quantity', 'return_items', { quantity: 0 }],
  ['return_items_inspection_valid', 'inspected more than returned', 'return_items', { sellable_qty: 2, damaged_qty: 1, rejected_qty: 0 }],
  ['return_items_inspection_valid', 'inspection half filled', 'return_items', { sellable_qty: 1 }],
];

// [constraint, table, changes that keep every OTHER unique value different]
const uniqueCases = [
  ['users_email_key', 'users'],
  ['warehouses_code_key', 'warehouses'],
  ['categories_name_key', 'categories', { slug: 'new' }],
  ['categories_slug_key', 'categories', { name: 'New' }],
  ['products_slug_key', 'products'],
  ['product_variants_sku_key', 'product_variants'],
  ['inventory_balances_variant_id_warehouse_id_key', 'inventory_balances'],
  ['stock_transfers_transfer_number_key', 'stock_transfers'],
  ['stock_transfer_items_transfer_id_variant_id_key', 'stock_transfer_items'],
  ['purchase_orders_po_number_key', 'purchase_orders'],
  ['purchase_order_items_purchase_order_id_variant_id_key', 'purchase_order_items'],
  ['goods_receipts_grn_number_key', 'goods_receipts', { idempotency_key: 'new' }],
  ['goods_receipts_idempotency_key_key', 'goods_receipts', { grn_number: 'NEW' }],
  ['goods_receipt_items_goods_receipt_id_purchase_order_item_id_key', 'goods_receipt_items'],
  ['carts_user_id_key', 'carts'],
  ['cart_items_cart_id_variant_id_key', 'cart_items'],
  ['orders_order_number_key', 'orders', { idempotency_key: 'new' }],
  ['orders_user_id_idempotency_key_key', 'orders', { order_number: 'NEW' }],
  ['order_items_order_id_variant_id_key', 'order_items'],
  ['stock_reservations_one_active_per_item', 'stock_reservations'],
  ['payments_provider_order_id_key', 'payments', { provider_payment_id: 'new' }],
  ['payments_provider_payment_id_key', 'payments', { provider_order_id: 'new' }],
  ['webhook_events_provider_event_id_key', 'webhook_events'],
  ['returns_return_number_key', 'returns'],
  ['return_items_return_id_order_item_id_key', 'return_items'],
  ['refunds_provider_refund_id_key', 'refunds'],
];

function copyOf(table, changes = {}) {
  const { id, ...values } = rows[table];
  return { ...values, ...changes };
}

describe('CHECK constraints', () => {
  it.each(checkCases)('%s rejects: %s', async (constraint, _problem, table, change) => {
    const values = typeof change === 'function' ? change() : change;
    expect(await violatedRule(db, () => updateAll(db, table, values))).toBe(constraint);
  });

  it('accepts a transfer shortage with a reason', async () => {
    const change = { quantity_dispatched: 8, quantity_received: 6, quantity_damaged: 1, discrepancy_reason: '1 lost' };
    expect(await violatedRule(db, () => updateAll(db, 'stock_transfer_items', change))).toBeNull();
  });

  it('has a test for every CHECK constraint', async () => {
    const { rows: found } = await db.query(
      `SELECT conname FROM pg_constraint
       WHERE contype = 'c' AND connamespace = 'public'::regnamespace
         AND conrelid <> 'stock_movements'::regclass`, // see stockMovements.test.js
    );
    const tested = new Set(checkCases.map(([constraint]) => constraint));
    expect([...tested].sort()).toEqual(found.map((row) => row.conname).sort());
  });
});

describe('unique constraints', () => {
  it.each(uniqueCases)('%s rejects a duplicate', async (constraint, table, changes) => {
    expect(await violatedRule(db, () => insert(db, table, copyOf(table, changes)))).toBe(constraint);
  });

  it('rejects linking a supplier to the same variant twice', async () => {
    const duplicate = () => insert(db, 'supplier_variants', copyOf('supplier_variants'));
    expect(await violatedRule(db, duplicate)).toBe('supplier_variants_pkey');
  });

  it('allows a new active reservation after the old one is released', async () => {
    await updateAll(db, 'stock_reservations', { status: 'RELEASED' });
    const reserveAgain = () => insert(db, 'stock_reservations', copyOf('stock_reservations'));
    expect(await violatedRule(db, reserveAgain)).toBeNull();
  });

  it('has a test for every unique index', async () => {
    const { rows: found } = await db.query(
      `SELECT c.relname FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
       WHERE i.indisunique AND NOT i.indisprimary AND c.relnamespace = 'public'::regnamespace
         AND c.relname NOT LIKE '\\_prisma%'`,
    );
    expect(uniqueCases.map(([constraint]) => constraint).sort()).toEqual(found.map((row) => row.relname).sort());
  });
});
