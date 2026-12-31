import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createCatalogueApp } from '../support/catalogue.js';
import { insertValidRows } from '../support/fixtures.js';

let api;
let db;
beforeAll(async () => {
  api = await createCatalogueApp(inject('testDatabase'));
  db = await api.connect();
});
afterAll(() => api?.stop());

describe('every kind of reference to a variant', () => {
  it('is known to the delete check', async () => {
    const { rows } = await db.query(`
      SELECT conrelid::regclass::text AS table FROM pg_constraint
      WHERE contype = 'f' AND confrelid = 'product_variants'::regclass ORDER BY 1`);
    // A new table here must also be added to VARIANT_REFERENCES in products.service.js.
    expect(rows.map((row) => row.table)).toEqual([
      'cart_items', 'inventory_balances', 'order_items', 'purchase_order_items', 'stock_movements',
      'stock_transfer_items', 'supplier_variants',
    ]);
  });

  it('is named in the error message', async () => {
    const rows = await insertValidRows(db); // one row in every table
    const { product_id: productId, id } = rows.product_variants;
    const res = await api.send('delete', `/products/${productId}/variants/${id}`);
    expect(res.status).toBe(409);
    expect(res.body.error.message).toContain(
      'stock, stock history, transfers, purchase orders, customer orders, customer carts, supplier lists',
    );
  });
});
