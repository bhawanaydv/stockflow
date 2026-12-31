import { expect, vi } from 'vitest';
import { createCatalogueApp } from './catalogue.js';
import { ledgerMismatches } from './testDatabase.js';

// The catalogue test app plus shortcuts for stock. Stock history cannot be deleted, so tests
// do not clean up; each one works with its own new variants.
export async function createInventoryApp(connectionInfo) {
  const api = await createCatalogueApp(connectionInfo);
  const { applyStockChange } = await import('../../../src/modules/inventory/stockChange.js');
  const { releaseOrder, reserveOrder } = await import('../../../src/modules/inventory/reservations.js');
  const db = await api.connect();
  const category = await api.createCategory('Things');
  const otherWarehouse = await api.createWarehouse('BOM');
  let nextOrder = 1;

  const post = (path, defaults) => (input, role = 'INVENTORY_MANAGER') => {
    const body = { ...(role !== 'WAREHOUSE_STAFF' && { warehouseId: api.warehouse.id }), ...defaults, ...input };
    return api.send('post', `/inventory/${path}`, body, role);
  };
  const count = post('counts', { countedDamaged: 0, reason: 'Stock count' });

  const app = {
    ...api,
    db,
    otherWarehouse,
    count,
    damage: post('damage', { quantity: 1, reason: 'Broken' }),
    writeOff: post('write-offs', { quantity: 1, reason: 'Thrown away' }),

    async createVariantId(values) {
      return (await api.createProduct({ categoryId: category.id, ...values })).variants[0].id;
    },

    // A new variant with opening stock. Returns { variantId, version }.
    async createStock(countedOnHand, { countedDamaged = 0, warehouseId = api.warehouse.id } = {}) {
      const variantId = await app.createVariantId();
      const res = await count({ warehouseId, variantId, countedOnHand, countedDamaged, expectedVersion: 0, reason: 'Opening stock' });
      if (res.status !== 200) throw new Error(JSON.stringify(res.body));
      return { variantId, version: res.body.data.stock.stockVersion };
    },

    async stockOf(variantId, warehouseId = api.warehouse.id) {
      const { rows } = await db.query(
        'SELECT on_hand, reserved, damaged FROM inventory_balances WHERE variant_id = $1 AND warehouse_id = $2', [variantId, warehouseId],
      );
      return rows[0] && [rows[0].on_hand, rows[0].reserved, rows[0].damaged];
    },

    entriesOf: (variantId) => api.prisma.stockMovement.findMany({ where: { variantId }, orderBy: { id: 'asc' } }),

    // items: [[variantId, quantity], ...]
    createOrder(items, { warehouseId = api.warehouse.id, status = 'PENDING_PAYMENT' } = {}) {
      const number = nextOrder++;
      return api.prisma.order.create({
        data: {
          orderNumber: `ORD-${number}`, idempotencyKey: `key-${number}`, userId: api.users.CUSTOMER.id, warehouseId, status,
          subtotal: '0', total: '0', shipName: 'A', shipPhone: '1', shipLine1: 'B', shipCity: 'C', shipState: 'D', shipPincode: '110001',
          items: { create: items.map(([variantId, quantity]) => ({ variantId, quantity, productName: 'P', sku: 'S', unitPrice: '1' })) },
        },
        include: { items: { orderBy: { id: 'asc' } } },
      });
    },
    reserve: (order) => api.prisma.$transaction((tx) => reserveOrder(tx, order.id)),
    release: (order) => api.prisma.$transaction((tx) => releaseOrder(tx, order.id)),
    reservationsOf: (order) => api.prisma.stockReservation.findMany({ where: { orderItem: { orderId: order.id } }, orderBy: { id: 'asc' } }),
    changeStock: (options, tx) => (tx ? applyStockChange(tx, options) : api.prisma.$transaction((t) => applyStockChange(t, options))),

    // Runs actions while nobody can write to `table`. Each action gets as far as its write to
    // that table, keeping its locks, before the next one starts.
    whileTableIsLocked: (table, actions) => api.runBehindLock(`LOCK TABLE ${table} IN SHARE MODE`, actions),

    // Runs an action while the database refuses, for example, 'BEFORE INSERT ON audit_logs'.
    // The error log of the app is hidden meanwhile, because these errors are expected.
    async whileRefusing(when, action) {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      await db.query(`CREATE OR REPLACE FUNCTION refuse_write() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'refused'; END $$;
        CREATE TRIGGER refuse_write ${when} FOR EACH ROW EXECUTE FUNCTION refuse_write()`);
      try {
        return await action();
      } finally {
        await db.query(`DROP TRIGGER refuse_write ON ${when.split(' ').at(-1)}`);
        log.mockRestore();
      }
    },

    expectLedgerToMatch: async () => expect(await ledgerMismatches(db)).toEqual([]),
  };
  return app;
}

export const codeOf = (res) => res.body.error?.code;
